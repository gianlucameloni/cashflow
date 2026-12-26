import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { blank } from '../src/data'
import { budgetSummary, splitEntries, wealthAt } from '../src/analytics'
import { notificationCenter } from '../src/alerts'
import { closing, checkClosingUpdate } from '../src/closing'
import { fundAt } from '../src/funds'
import { emptyInvest } from '../src/invest'
import { entries, forecast, onDay } from '../src/model'
import { bankReference, bankReview, commitReview } from '../src/reconcile'
import { schema, validate } from '../src/schema'
import type { Data, Move } from '../src/types'
import { project, monetary } from '../src/yields'
import type { Lock } from '../src/yieldTypes'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2029, 0, 10))
})
afterEach(() => {
  vi.useRealTimers()
})

const start = '2026-01-01'
const bank = { id: 'a', name: 'Corrente', start, value: 100000 }
const reserve = { id: 'b', name: 'Riserva', start, value: 50000 }
const card = { id: 'c', name: 'Carta', start, account: 'a', close: 20, pay: 15, limit: 200000 }
const lock: Lock = {
  id: 'l',
  name: 'Deposito',
  account: 'b',
  start,
  end: '2026-02-01',
  value: 400000,
  basis: 365,
  rate: 3.65,
  interval: 0,
  tax: 26,
  notice: 5,
  release: 'partial',
  paid: 'keep',
  pending: 'keep',
}
function ledger(patch: Partial<Data>) {
  const d = schema.parse({ ...blank(), accounts: [bank], ...patch })
  validate(d)
  return d
}
function move(id: string, start: string, value: number, patch: Partial<Move> = {}): Move {
  return { id, name: id, start, value, category: 'Casa', account: 'a', ...patch }
}
function budget(d: Data, date: string, category = '') {
  const b = d.budgets.find((b) => b.month === date.slice(0, 7) && b.category === category)!
  return budgetSummary(b, d.budgets, splitEntries(entries(d, b.month + '-01', onDay(b.month, 31))), date)
}

test('deposito a scadenza: capitale già in patrimonio, cedola stimata poi riconciliata', () => {
  const d = ledger({ accounts: [{ ...reserve, kind: 'deposit', value: 1000000 }], locks: [lock] })
  expect(closing(d, '2026-01')).toMatchObject({ net: 1000000, locked: 400000, accrued: 918 })
  expect(forecast(d, '2026-01').rows.at(-1)).toMatchObject({ available: 600000 })
  expect(forecast(d, '2026-02').rows[0]).toMatchObject({ available: 1000918, total: 1000918 })
  expect(closing(d, '2026-02')).toMatchObject({ net: 1000000, spending: 0, income: 0 })
  const events = project(d, '2026-02-01').events.filter(monetary)
  expect(events.map((e) => e.sum)).toEqual([1240, -322])
  const paid = ledger({
    ...d,
    moves: events.map((e) =>
      move(e.kind, e.date, e.sum, {
        account: 'b',
        yieldKey: e.key,
        category: e.sum > 0 ? 'Finanza' : 'Imposte',
      }),
    ),
  })
  expect(closing(paid, '2026-02')).toMatchObject({ net: 1000918, income: 1240, spending: 322 })
  expect(forecast(paid, '2026-02').rows.at(-1)?.total).toBe(1000918)
  expect(entries(paid, start, '2026-02-28')).toHaveLength(2)
})

test('svincolo parziale con preavviso: il capitale arriva sul corrente una volta sola', () => {
  const d = ledger({
    accounts: [bank, { ...reserve, kind: 'deposit', value: 400000 }],
    locks: [{ ...lock, destination: 'a', rate: 0, exits: [{ date: '2026-01-06', value: 30000 }] }],
  })
  const jan = forecast(d, '2026-01')
  expect(jan.rows[9]).toMatchObject({ balances: { a: 100000, b: 400000 }, available: 100000 })
  expect(jan.rows[10]).toMatchObject({ balances: { a: 130000, b: 370000 }, available: 130000 })
  expect(forecast(d, '2026-02').rows[0]).toMatchObject({ balances: { a: 500000, b: 0 }, available: 500000 })
  expect(entries(d, start, '2026-02-28')).toEqual([])
  for (const month of ['2026-01', '2026-02'])
    expect(closing(d, month)).toMatchObject({ spending: 0, income: 0, net: 500000 })
})

test('scontrino diviso, reso e previsione confermata o annullata', () => {
  const category = 'Alimentari'
  const shopping = move('Spesa', '2026-01-05', -10000, {
    splits: [
      { category, value: -6550 },
      { category: 'Casa', value: -3450 },
    ],
  })
  const refund = move('Reso', '2026-01-07', 1050, { category, kind: 'refund' })
  for (const status of ['planned', 'confirmed', 'cancelled'] as const) {
    const d = ledger({
      accounts: [{ ...bank, value: 120000 }, reserve],
      budgets: [{ id: 'limit', category, month: '2026-01', value: 30000 }],
      moves: [shopping, refund, move('Mercato', '2026-01-12', -4000, { category, status })],
    })
    const confirmed = status === 'confirmed'
    const planned = status === 'planned'
    expect(budget(d, planned ? '2026-01-08' : '2026-01-12', category)).toMatchObject({
      spent: confirmed ? 9500 : 5500,
      reserved: planned ? 4000 : 0,
      remaining: status === 'cancelled' ? 24500 : 20500,
    })
    expect(forecast(d, '2026-01').rows[11].balances.a).toBe(status === 'cancelled' ? 111050 : 107050)
    expect(closing(d, '2026-01')).toMatchObject({
      spending: confirmed ? 12950 : 8950,
      net: confirmed ? 157050 : 161050,
      income: 0,
    })
  }
})

test('acquisti a cavallo della chiusura e giroconto modificato e rimosso', () => {
  const category = 'Svago'
  const purchases = [
    move('Teatro', '2026-01-20', -12000, { account: 'c', category }),
    move('Cinema', '2026-01-21', -3000, { account: 'c', category }),
  ]
  for (const amount of [0, 6000, 4000]) {
    const d = ledger({
      accounts: [{ ...bank, value: 20000, min: 10000 }, reserve],
      cards: [card],
      budgets: [{ id: 'limit', category, month: '2026-01', value: 20000 }],
      moves: amount
        ? [
            ...purchases,
            move('Copertura', '2026-02-14', -amount, {
              account: 'b',
              kind: 'transfer',
              to: 'a',
            }),
          ]
        : purchases,
    })
    expect(budget(d, '2026-01-31', category).remaining).toBe(5000)
    const jan = forecast(d, '2026-01')
    expect(jan.bills.map((b) => [b.date, b.lines.map((l) => l.item.name)])).toEqual([
      ['2026-02-15', ['Teatro']],
      ['2026-03-15', ['Cinema']],
    ])
    expect(wealthAt([], jan.rows[19]).net).toBe(58000)
    expect(closing(d, '2026-01')).toMatchObject({ spending: 15000, net: 55000, cardDebt: 15000 })
    for (const [month, cash, debt] of [
      ['2026-02', 8000, 3000],
      ['2026-03', 5000, 0],
    ] as const) {
      expect(forecast(d, month).rows[14].balances).toEqual({ a: cash + amount, b: 50000 - amount })
      expect(closing(d, month)).toMatchObject({ net: 55000, spending: 0, income: 0, cardDebt: debt })
      // A missed February threshold is already visible on the first day of March.
      const alreadyLow = month === '2026-03' && !amount
      const alerts = notificationCenter(d, month + '-01').alerts.filter((a) => a.kind === 'cash')
      expect(alerts.map((a) => [a.label, a.date, a.amount])).toEqual(
        cash + amount < 10000
          ? [['Corrente', month + (alreadyLow ? '-01' : '-15'), alreadyLow ? 8000 : cash + amount]]
          : [],
      )
    }
  }
})

test('estratto bisestile, doppione esplicito, confronto e rettifica', () => {
  const category = 'Utenze'
  const series = move('Luce', '2028-01-31', -8000, {
    category,
    frequency: 'monthly',
    status: 'planned',
    skip: ['2028-01-31'],
  })
  const d = ledger({ moves: [series], budgets: [{ id: 'limit', category, month: '2028-02', value: 10000 }] })
  const day = '2028-02-28'
  const row = move('csv', day, -8250, { name: 'Luce', category })
  const [line] = bankReview(d, 'a', [row])
  expect(line.targets[0].date).toBe('2028-02-29')
  expect(budget(d, day, category).reserved).toBe(8000)
  const next = commitReview(d, [{ item: line.item, target: line.targets[0] }])
  validate(next)
  expect(budget(next, day, category)).toMatchObject({ spent: 8250, reserved: 0, remaining: 1750 })
  expect(entries(next, '2028-03-01', '2028-03-31').map((e) => [e.date, e.sum])).toEqual([
    ['2028-03-31', -8000],
  ])
  const [duplicate] = bankReview(next, 'a', [{ ...row, id: 'second' }])
  expect(duplicate.reason).toContain('duplicato')
  const twice = commitReview(next, [{ item: duplicate.item }])
  validate(twice)
  expect(closing(twice, '2028-02').spending).toBe(16500)
  const compared = bankReference(next, 'a', day, 91500)
  expect(closing(compared, '2028-02')).toMatchObject({ spending: 8250, net: 91750 })
  const difference =
    compared.reconciliations![0].value - forecast(compared, '2028-02', 'a', true).rows[27].total
  expect(difference).toBe(-250)
  const corrected = ledger({
    ...compared,
    moves: [...next.moves, move('Scarto', day, difference, { kind: 'adjustment' })],
  })
  expect(closing(corrected, '2028-02')).toMatchObject({ spending: 8250, net: 91500 })
  const skipped = ledger({ moves: [{ ...series, start: '2027-01-31', skip: ['2027-02-28'] }] })
  expect(entries(skipped, '2027-02-01', '2027-03-31').map((e) => e.date)).toEqual(['2027-03-31'])
})

test('apertura con debito carta pregresso senza acquisti fittizi', () => {
  const d = ledger({ cards: [{ ...card, openingDebt: 15000, openingDue: '2026-01-15' }] })
  const jan = forecast(d, '2026-01')
  expect(jan.bills[0].lines).toEqual([])
  expect(jan.rows[13]).toMatchObject({ total: 100000, cardDebt: 15000 })
  expect(jan.rows[14]).toMatchObject({ total: 85000, cardDebt: 0 })
  for (const row of jan.rows) expect(wealthAt([], row).net).toBe(85000)
  expect(entries(d, start, '2026-01-31')).toEqual([])
})

test('valutazioni datate di immobile e mutuo senza effetti sul conto', () => {
  const date = '2026-02-15'
  const d = ledger({
    assets: [
      {
        id: 'home',
        name: 'Casa',
        debt: false,
        kind: 'Immobile',
        history: [
          { date: start, value: 500000 },
          { date, value: 480000 },
        ],
      },
      {
        id: 'loan',
        name: 'Mutuo',
        debt: true,
        kind: 'Mutuo',
        history: [
          { date: start, value: 200000 },
          { date, value: 190000 },
        ],
      },
    ],
  })
  expect(
    forecast(d, '2026-02')
      .rows.slice(13, 16)
      .map((r) => [r.total, wealthAt(d.assets, r).net]),
  ).toEqual([
    [100000, 400000],
    [100000, 390000],
    [100000, 390000],
  ])
  expect(entries(d, start, '2026-02-28')).toEqual([])
})

function investment(date: string): Data['invest'] {
  return {
    ...emptyInvest(),
    portfolios: [{ id: 'p', name: 'Portafoglio', account: 'a' }],
    instruments: [
      {
        id: 'etf',
        name: 'ETF',
        ticker: 'SWDA',
        market: 'XMIL',
        isin: 'IE00B4L5Y983',
        provider: 'manual',
        symbol: '',
        assetClass: 'Azioni',
        region: 'Mondo',
      },
    ],
    trades: [
      {
        id: 'buy',
        portfolio: 'p',
        instrument: 'etf',
        date,
        kind: 'buy',
        quantity: 1,
        price: 100,
        fees: 150,
        tax: 0,
      },
    ],
  }
}

test('acquisto ETF: solo la commissione consuma il budget, riga bancaria già contabilizzata', () => {
  const d = ledger({
    invest: investment(start),
    budgets: [{ id: 'limit', category: '', month: '2026-01', value: 10000 }],
  })
  expect(bankReview(d, 'a', [move('CSV', start, -10150)])[0].reason).toContain('eseguito')
  expect(forecast(d, '2026-01').rows[0].total).toBe(89850)
  expect(budget(d, start)).toMatchObject({ spent: 150, remaining: 9850 })
  expect(closing(d, '2026-01')).toMatchObject({ spending: 150, net: 99850 })
})

test('un anno di stipendio, affitto, bollette, carta, deposito, ETF e imprevisto coperto dal fondo', () => {
  const monthly = { frequency: 'monthly' } as const
  const emergency = '2026-06-08'
  let d = ledger({
    accounts: [bank, { ...reserve, value: 400000, kind: 'deposit' }],
    cards: [card],
    locks: [{ ...lock, rate: 0, end: '2026-10-01', destination: 'a' }],
    invest: investment('2026-04-04'),
    funds: [
      {
        id: 'fund',
        name: 'Imprevisti',
        account: 'a',
        start,
        initial: 20000,
        target: 20000,
        changes: [{ date: emergency, value: -8000, move: 'Guasto' }],
      },
    ],
    budgets: [{ id: 'annual', category: '', month: '2026', value: 1300000 }],
    moves: [
      move('Stipendio', start, 200000, { ...monthly, category: 'Stipendio', kind: 'income' }),
      move('Affitto', '2026-01-02', -70000, monthly),
      move('Gas', '2026-01-31', -10000, { ...monthly, category: 'Utenze' }),
      move('Spesa', '2026-01-10', -20000, { ...monthly, account: 'c', category: 'Alimentari' }),
      move('Guasto', emergency, -8000, { account: 'c' }),
    ],
  })
  for (let i = 1; i <= 12; i++) {
    const month = '2026-' + String(i).padStart(2, '0')
    const summary = closing(d, month)
    const debt = i === 6 ? 28000 : 20000
    const deposit = i < 10 ? 400000 : 0
    const net = 500000 + i * 100000 - (i >= 4 ? 150 : 0) - (i >= 6 ? 8000 : 0)
    expect(summary, month).toMatchObject({
      income: 200000,
      spending: i === 4 ? 100150 : i === 6 ? 108000 : 100000,
      cardDebt: debt,
      net,
      locked: deposit,
    })
    const last = forecast(d, month).rows.at(-1)!
    expect(last.balances).toEqual({ a: net + debt - deposit - (i >= 4 ? 10000 : 0), b: deposit })
    expect(fundAt(d.funds![0], last.date)).toBe(i < 6 ? 20000 : 12000)
    const next = ledger({ ...d, closings: [...(d.closings ?? []), summary] })
    checkClosingUpdate(d, next)
    d = next
  }
  expect(budgetSummary(d.budgets[0], d.budgets, entries(d, start, '2026-12-31'), '2026-12-31')).toMatchObject(
    { spent: 1208150, reserved: 0, remaining: 91850 },
  )
  const january = forecast(d, '2027-01').rows
  expect(january[13].cardDebt).toBe(40000)
  expect(january[14].cardDebt).toBe(20000)
  expect(january[14].total - january[13].total).toBe(-20000)
})
