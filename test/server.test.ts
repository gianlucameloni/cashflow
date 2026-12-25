import { test, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { server } from '../src/server'
import { demo } from '../src/demo'
import { billing, entries, forecast, postings, occurrences } from '../src/model'
import { blank } from '../src/data'
import { wealthAt, splitEntries } from '../src/analytics'

test('SQLite persists changes and rejects stale versions, invalid references and foreign origins', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-db-'))
  const app = await server(dir, false)
  const payload = { version: 0, data: demo('2026-03') }
  const put = { method: 'PUT', url: '/api', payload } as const
  expect((await app.inject({ ...put, headers: { origin: 'https://example.net' } })).statusCode).toBe(403)
  expect(
    (await app.inject({ ...put, payload: { version: 0, data: { ...payload.data, accounts: [] } } }))
      .statusCode,
  ).toBe(400)
  const results = await Promise.all([app.inject(put), app.inject(put)])
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409])
  await app.close()
  const reopened = await server(dir, false)
  const saved = (await reopened.inject('/api')).json()
  expect(saved.version).toBe(1)
  expect(saved.data.moves).toEqual(payload.data.moves)
  await reopened.close()
})

test('card cycle inclusive of close, leap day and monthly exceptions', () => {
  const d = demo('2024-01'),
    card = { ...d.cards[0], close: 20, pay: 31 }
  expect(billing(card, '2024-02-20')).toEqual({ close: '2024-02-20', pay: '2024-02-29' })
  expect(billing(card, '2024-02-21')).toEqual({ close: '2024-03-20', pay: '2024-03-31' })
  expect(
    occurrences({ ...d.moves[0], frequency: 'yearly', start: '2024-02-29' }, '2024-03-01', '2028-03-01'),
  ).toEqual(['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'])
})

test('cash, spending and wealth stay consistent across settlement and principal repayment', () => {
  const d = blank(),
    start = '2024-01-01'
  d.accounts = [{ id: 'a', name: 'A', start, value: 500000 }]
  d.cards = [{ ...demo('2024-02').cards[0], account: 'a', start }]
  d.assets = [
    { id: 'debt', name: 'Loan', debt: true, kind: 'Mutuo', history: [{ date: start, value: 90000 }] },
  ]
  d.moves = [
    {
      id: 'purchase',
      account: 'visa',
      start: '2024-01-15',
      name: 'Acquisto',
      value: -150000,
      category: 'Shopping',
    },
    {
      id: 'loan',
      name: 'Rata',
      start: '2024-02-16',
      account: 'a',
      value: -25000,
      category: 'Casa',
      splits: [
        { category: 'Capitale', asset: 'debt', value: -20000 },
        { category: 'Interessi', value: -5000 },
      ],
    },
  ]
  const items = entries(d, start, '2024-02-29')
  expect(splitEntries(items).map((e) => e.sum)).toEqual([-150000, -5000])
  for (const e of items) expect(postings(e).reduce((s, p) => s + p.sum, 0)).toBe(0)
  const rows = forecast(d, '2024-02').rows
  expect(rows[13].total).toBe(500000)
  expect(rows[14].total).toBe(350000)
  expect(rows[14].cardDebt).toBe(0)
  expect(rows.slice(13, 16).map((r) => wealthAt(d.assets, r, items).net)).toEqual([260000, 260000, 255000])
})

test('Caddy HTTPS keeps the allowed Host and origin, forwarded headers cannot bypass checks', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-proxy-'))
  const previous = process.env.CASHFLOW_ALLOWED_HOSTS
  process.env.CASHFLOW_ALLOWED_HOSTS = 'cashflow.home.arpa, Cashflow.Example.LAN'
  const app = await server(dir, false)
  try {
    const host = 'cashflow.home.arpa'
    const headers = { host, origin: 'https://' + host, 'x-forwarded-proto': 'https' }
    const payload = (await app.inject({ url: '/api', headers })).json()
    expect(payload.version).toBe(0)
    expect((await app.inject({ url: '/api', method: 'PUT', headers, payload })).statusCode).toBe(200)
    for (const host of ['cashflow.example.lan:8443', '127.0.0.1:3000', '[::1]:3000']) {
      expect((await app.inject({ url: '/health', headers: { host } })).statusCode).toBe(200)
    }
    const denied = await app.inject({
      url: '/api',
      headers: { host: 'untrusted.invalid', 'x-forwarded-host': host },
    })
    expect(denied.statusCode).toBe(403)
    expect(
      (await app.inject({ url: '/api', headers: { ...headers, origin: 'https://other.invalid' } }))
        .statusCode,
    ).toBe(403)
  } finally {
    await app.close()
    if (previous === undefined) delete process.env.CASHFLOW_ALLOWED_HOSTS
    else process.env.CASHFLOW_ALLOWED_HOSTS = previous
  }
})
