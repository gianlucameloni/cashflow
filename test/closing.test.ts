import { test, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { server } from '../src/server'
import { blank } from '../src/data'
import { changesClosedHistory, closing, checkClosingUpdate } from '../src/closing'
import type { Data } from '../src/types'

const start = '2024-01-01'
function example(): Data {
  const data: Data = {
    ...blank(),
    baselineDate: start,
    accounts: [{ id: 'a', name: 'Deposito', value: 1000000, kind: 'deposit', start }],
    cards: [
      {
        id: 'v',
        name: 'Carta',
        account: 'a',
        close: 31,
        pay: 15,
        limit: 200000,
        start,
        openingDebt: 20000,
        openingDue: '2024-02-15',
      },
    ],
    assets: [
      { id: 'home', name: 'Casa', kind: 'Immobile', debt: false, history: [{ date: start, value: 9000000 }] },
    ],
    moves: [
      {
        id: 'food',
        name: 'Spesa',
        value: -10000,
        category: 'Alimentari',
        account: 'a',
        start,
        frequency: 'monthly',
      },
      { id: 'rent', name: 'Canone', value: -50000, category: 'Casa', account: 'a', start, status: 'planned' },
    ],
    rates: [{ id: 'r', account: 'a', start, basis: 365, interval: 3, rate: 3.65, tax: 0 }],
    budgets: [{ id: 'b', month: '2024-01', category: 'Alimentari', value: 20000 }],
  }
  return { ...data, closings: [closing(data, '2024-01')] }
}
test('consuntivo esclude spese previste e saldi iniziali e distingue debito e maturato', () => {
  const d = example()
  expect(d.closings![0]).toMatchObject({
    net: 9970000,
    spending: 10000,
    income: 0,
    cardDebt: 20000,
    accrued: 3069,
  })
  expect(closing(d, '2024-02')).toMatchObject({ net: 9960000, spending: 10000, cardDebt: 0 })
})
test('restano modificabili gli eventi successivi, comprese le variazioni di condizioni e serie', () => {
  const d = example()
  const next = structuredClone(d)
  next.cards[0].changes = [{ start: '2024-02-01', close: 28, pay: 9, account: 'a', limit: 250000 }]
  next.moves[0].end = '2024-01-31'
  next.moves.push({ ...next.moves[0], id: 'v2', value: -40000, start: '2024-02-01', end: undefined })
  next.rates!.push({ ...next.rates![0], id: 'r2', start: '2024-02-01', basis: 360 })
  next.assets[0].history.push({ date: '2024-02-01', value: 10000000 })
  expect(changesClosedHistory(d, next)).toBe(false)
  expect(closing(next, '2024-01')).toEqual(d.closings![0])
  for (const change of [
    (x: Data) => (x.moves[0].category = 'Casa'),
    (x: Data) => (x.moves[0].skip = [start]),
    (x: Data) => x.assets[0].history[0].value++,
    (x: Data) => x.cards[0].openingDebt!++,
    (x: Data) => x.budgets[0].value++,
    (x: Data) => x.accounts[0].value++,
    (x: Data) => (x.rates![0].basis = 360),
    (x: Data) =>
      x.moves.push({
        ...x.moves[0],
        id: 'valuta',
        start: '2024-02-01',
        valueDate: '2024-01-31',
        frequency: undefined,
      }),
  ]) {
    const bad = structuredClone(d)
    change(bad)
    expect(changesClosedHistory(d, bad)).toBe(true)
  }
  const settled = example()
  settled.closings!.push(closing(settled, '2024-02'))
  expect(
    changesClosedHistory(settled, {
      ...settled,
      payments: { 'v:2024-01-01:opening': { date: '2024-03-01', paid: false } },
    }),
  ).toBe(true)
})
test('backup verificato, riapertura esplicita, concorrenza SQLite e protezione degli archivi precedenti', async () => {
  const app = await server(mkdtempSync(join(tmpdir(), 'cash-close-')), false)
  const d = example()
  const put = (version: number, data: Data, reopenFrom?: string) =>
    app.inject({ method: 'PUT', url: '/api', payload: { version, data, reopenFrom } })
  try {
    const fake = structuredClone(d)
    fake.closings![0].net++
    expect((await put(0, fake)).statusCode).toBe(400)
    expect((await put(0, d)).statusCode).toBe(200)
    const next = { ...d, closings: [...d.closings!, closing(d, '2024-02')] }
    expect((await put(1, next)).statusCode).toBe(200)
    expect((await put(2, blank())).statusCode).toBe(400)
    expect((await put(2, d)).statusCode).toBe(400)
    expect((await put(2, { ...d, moves: [] }, '2024-02')).statusCode).toBe(400)
    expect((await put(2, d, '2024-02')).statusCode).toBe(200)
    expect((await put(2, { ...d, closings: [] }, '2024-01')).statusCode).toBe(409)
    expect((await put(3, { ...d, closings: [] }, '2024-01')).statusCode).toBe(200)
    expect((await put(4, blank())).statusCode).toBe(200)
    expect(() => checkClosingUpdate(blank(), { ...d, closings: [closing(d, '2199-12')] })).toThrow()
  } finally {
    await app.close()
  }
})
