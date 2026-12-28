import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, vi } from 'vitest'
import { notificationCenter } from '../src/alerts'
import { notifier, digest } from '../src/dispatch'
import { blank } from '../src/data'
import { demo } from '../src/demo'

function sample() {
  const d = blank()
  const start = '2024-01-01'
  d.accounts = [{ id: 'bank', name: 'Privato', start, value: 100000, min: 90000 }]
  d.cards = [{ id: 'visa', name: 'Carta segreta', account: 'bank', start, limit: 100000, close: 29, pay: 1 }]
  const purchase = { name: 'Negozi privati', category: 'Spesa', account: 'visa' }
  d.moves = [
    { ...purchase, id: 'a', start: '2024-02-29', value: -20000 },
    { ...purchase, id: 'b', start: '2024-02-29', kind: 'refund', value: 4000 },
    { ...purchase, id: 'c', start: '2024-02-29', value: -1500, status: 'planned' },
  ]
  d.budgets = [{ id: 'food', category: 'Spesa', value: 21000, month: '2024-02' }]
  return d
}

test('la spesa usa il budget a febbraio, il saldo della carta incide sul conto a marzo', () => {
  const data = sample()
  const { alerts } = notificationCenter(data, '2024-02-28')
  expect(alerts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'card', amount: -17500, date: '2024-03-01' }),
      expect.objectContaining({ kind: 'cash', amount: 82500, threshold: 90000, date: '2024-03-01' }),
      expect.objectContaining({ kind: 'budget', amount: 17500 }),
    ]),
  )
  const { week, month } = notificationCenter(data, '2024-03-04')
  expect(month).toMatchObject({ from: '2024-02-01', to: '2024-02-29', income: 0, spending: 16000 })
  expect(week).toMatchObject({ from: '2024-02-26', to: '2024-03-03', income: 0, spending: 16000 })
  data.payments['visa:2024-02-29'] = { date: '2024-03-01', paid: true }
  expect(notificationCenter(data, '2024-02-28').alerts.some((a) => a.kind === 'card')).toBe(false)
})
test('un budget è urgente solo quando lo supera la spesa effettiva', () => {
  const data = sample()
  const budget = (value: number, day: string) => {
    data.budgets[0].value = value
    return notificationCenter(data, day).alerts.find((a) => a.kind === 'budget')
  }
  // 160 € spesi il 29 febbraio, altri 15 € solo previsti.
  expect(budget(16500, '2024-02-29')).toMatchObject({ severity: 'warning', title: 'Supererai il budget' })
  expect(budget(17500, '2024-02-29')).toMatchObject({ severity: 'warning' })
  expect(budget(17500, '2024-02-29')?.title).toBeUndefined()
  expect(budget(16000, '2024-02-29')).toMatchObject({ severity: 'warning', title: 'Supererai il budget' })
  expect(budget(15999, '2024-02-29')).toMatchObject({ severity: 'critical', title: 'Budget superato' })
  // Il giorno prima gli stessi importi sono ancora impegni.
  expect(budget(15999, '2024-02-28')).toMatchObject({ severity: 'warning', title: 'Supererai il budget' })
  const order = notificationCenter({ ...data, budgets: [{ ...data.budgets[0], value: 100 }] }, '2024-02-29')
  expect(order.alerts[0]).toMatchObject({ kind: 'budget', severity: 'critical' })
  expect(order.alerts.length).toBeGreaterThan(1)
})
test('rate saltate, scadenze e prezzi fermi', () => {
  const d = demo('2024-02')
  const inv = d.invest!
  inv.plans = [
    {
      id: 'p',
      portfolio: 'directa',
      instrument: 'swda',
      start: '2024-01-29',
      amount: 1000,
      fees: 150,
      skip: ['2024-01-29'],
    },
  ]
  inv.quotes = [{ instrument: 'swda', date: '2024-02-24', source: 'manual', price: 105 }]
  const base = { rate: 3, tax: 26, basis: 365 as const, interval: 3, account: 'deposit', start: '2024-01-01' }
  d.rates = [{ ...base, id: 'interest', end: '2024-03-12' }]
  d.locks = [
    {
      ...base,
      id: 'l',
      end: '2024-03-06',
      value: 80000,
      name: 'Vincolo',
      release: 'none',
      notice: 0,
      paid: 'keep',
      pending: 'keep',
    },
  ]
  const kinds = (day: string) => notificationCenter(d, day).alerts.map((a) => a.kind)
  expect(kinds('2024-02-28')).not.toContain('plan')
  expect(kinds('2024-02-28')).not.toContain('price')
  expect(kinds('2024-02-29')).toEqual(expect.arrayContaining(['price', 'plan', 'rate', 'release']))
  inv.plans[0].skip!.push('2024-02-29')
  expect(kinds('2024-02-29')).not.toContain('plan')
})
test('riepiloghi solo a periodo concluso e nessun dato nominativo', () => {
  const center = notificationCenter(sample(), '2024-03-01')
  expect(digest(center, '2024-03-01')).toContain('Mese precedente')
  expect(digest(center, '2024-03-01')).not.toMatch(/€|Privato|segreta/)
  expect(digest(center, '2024-03-01', true)).toContain('160,00')
  expect(digest(center, '2024-03-01', true)).not.toMatch(/Privato|segreta/)
  expect(digest(notificationCenter(sample(), '2024-03-04'), '2024-03-04')).toContain('Settimana precedente')
  expect(digest(notificationCenter(blank(), '2024-03-04'), '2024-03-04')).toBe('')
})
test('invii solo con consenso, alle 08:00 italiane e una volta per giorno anche al riavvio', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-notify-'))
  const env: NodeJS.ProcessEnv = {
    CASHFLOW_NTFY_URL: 'https://ntfy.example.invalid/private-topic',
    CASHFLOW_NTFY_TOKEN: 'client-secret',
    CASHFLOW_WEBHOOK_URL: 'https://hooks.example.invalid/private',
    CASHFLOW_TELEGRAM_TOKEN: '123:example',
    CASHFLOW_TELEGRAM_CHAT: '123',
  }
  const post = vi.fn(
    async (_url: URL | string | Request, _init?: RequestInit) => new Response(null, { status: 200 }),
  )
  const read = async () => sample()
  const morning = new Date('2024-02-28T07:00:00Z')
  let service = notifier(dir, read, env, post)
  await service.tick(morning)
  expect(post).not.toHaveBeenCalled()
  service.close()
  env.CASHFLOW_NOTIFICATIONS = '1'
  service = notifier(dir, read, env, post)
  await service.tick(new Date('2024-02-28T06:59:59Z'))
  expect(post).not.toHaveBeenCalled()
  post.mockRejectedValueOnce(Error('secret'))
  await service.tick(morning)
  expect(post).toHaveBeenCalledTimes(3)
  expect(service.status().channels[0].state).toBe('failed')
  expect(JSON.stringify(service.status())).not.toMatch(/secret|example|https|123/)
  for (const [, init] of post.mock.calls) {
    expect(String(init?.body)).not.toMatch(/Privato|segreta|€|Negozi/)
    expect(init?.redirect).toBe('error')
  }
  service.close()
  service = notifier(dir, read, env, post)
  await service.tick(morning)
  expect(post).toHaveBeenCalledTimes(3)
  await service.tick(new Date('2024-02-29T07:00:00Z'))
  expect(post).toHaveBeenCalledTimes(6)
  service.close()
})
