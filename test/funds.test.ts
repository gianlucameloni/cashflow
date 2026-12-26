import { expect, test } from 'vitest'
import { blank } from '../src/data'
import { fundAt, fundHistory, type Fund } from '../src/funds'
import { investible, capacities, simulationBase } from '../src/simulation'
import { schema, validate } from '../src/schema'
import { closing, checkClosingUpdate } from '../src/closing'
import { forecast, entries } from '../src/model'
import { sum, spend, wealthAt } from '../src/analytics'
import { emptyInvest } from '../src/invest'

const start = '2024-01-01'
const account = 'bank'
const fund: Fund = {
  id: 'emergency',
  account,
  name: 'Emergenze',
  start,
  initial: 20000,
  target: 30000,
  changes: [],
}
function fixture() {
  const d = blank()
  d.accounts = [{ id: account, name: 'Conto principale', start, value: 100000, min: 10000 }]
  d.funds = [structuredClone(fund)]
  return d
}
test('monthly top-ups cap at target, handle leap years and resume after release without banking entries', () => {
  const d = fixture()
  const f = d.funds![0]
  f.monthly = { amount: 7000, start: '2024-01-31', end: '2024-04-30' }
  f.changes = [{ date: '2024-03-10', value: -10000 }]
  expect(fundAt(f, '2023-12-31')).toBe(0)
  expect(fundAt(f, '2024-02-28')).toBe(27000)
  expect(fundAt(f, '2024-02-29')).toBe(30000)
  expect(fundHistory(f, '2024-04-30').map((x) => x.value)).toEqual([20000, 7000, 3000, -10000, 7000, 3000])
  expect(schema.parse(d).funds).toEqual(d.funds)
  expect(entries(d, start, '2024-04-30')).toHaveLength(0)
  const row = forecast(d, '2024-04').rows.at(-1)!
  expect(row.total).toBe(100000)
  expect(wealthAt([], row).net).toBe(100000)
  expect(investible(d, start, 90, account).amount).toBe(60000)
  expect(
    capacities(simulationBase(d, account, start), d.accounts[0], {
      budgetShare: 100,
      uplift: 0,
      uncertainShare: 100,
      margin: 0,
    })[1].capacity,
  ).toBe(60000)
})
test('using a fund on a card expense protects pending and paid statements exactly once', () => {
  const d = fixture()
  d.cards = [{ id: 'card', account, name: 'Visa', start, pay: 15, close: 31, limit: 100000 }]
  d.moves = [
    { id: 'purchase', account: 'card', name: 'Spesa', category: 'Spesa', start: '2024-01-31', value: -12000 },
  ]
  d.funds![0].changes = [{ date: '2024-01-31', value: -12000, move: 'purchase' }]
  validate(d)
  expect(sum(entries(d, start, '2024-02-29'), spend)).toBe(12000)
  expect(closing(d, '2024-01')).toMatchObject({ spending: 12000, net: 88000, cardDebt: 12000 })
  expect(closing(d, '2024-02')).toMatchObject({ spending: 0, net: 88000, cardDebt: 0 })
  const untilJan = investible(d, start, 31, account)
  expect(untilJan.accounts[0].points.at(-1)).toMatchObject({ funds: 8000, deferred: 12000, available: 70000 })
  expect(investible(d, start, 60, account).amount).toBe(70000)
  d.funds!.push({ ...fund, id: 'other', changes: [{ date: '2024-01-31', value: -1, move: 'purchase' }] })
  expect(() => validate(d)).toThrow(/spesa collegata/)
  d.funds!.pop()
  d.moves = []
  expect(() => validate(d)).toThrow(/spesa collegata/)
})
test('investible liquidity separates account minima, excludes uncertain income, handles budgets, transfers, locks and PAC', () => {
  const d = fixture()
  d.accounts.push({ id: 'savings', name: 'Deposito', start, value: 80000 })
  d.locks = [
    {
      account: 'savings',
      id: 'lock',
      name: 'Vincolo',
      value: 50000,
      start,
      end: '2025-01-01',
      basis: 365,
      interval: 0,
      rate: 0,
      tax: 0,
      release: 'none',
      notice: 0,
      paid: 'keep',
      pending: 'keep',
    },
  ]
  d.moves = [
    {
      id: 'm1',
      account,
      name: 'Spesa',
      category: 'Casa / Energia',
      start: '2024-01-05',
      value: -5000,
      frequency: 'monthly',
      skip: ['2024-02-05'],
    },
    {
      id: 'm2',
      account,
      name: 'Rimborso',
      category: 'Casa / Energia',
      kind: 'refund',
      start: '2024-01-06',
      value: 1000,
    },
    { id: 'm3', account, name: 'Giroconto', category: '', to: 'savings', start: '2024-01-08', value: -10000 },
    {
      id: 'm4',
      account,
      name: 'Bonus',
      category: 'Entrate',
      start: '2024-01-04',
      value: 60000,
      status: 'planned',
    },
  ]
  d.budgets = [
    { id: 'b1', category: '', value: 20000, month: '2024-01' },
    { id: 'b2', category: 'Casa', value: 10000, month: '2024-01' },
    { id: 'b3', category: 'Casa / Energia', value: 7000, month: '2024' },
  ]
  d.invest = {
    ...emptyInvest(),
    portfolios: [{ id: 'p', account, name: 'Broker' }],
    instruments: [
      {
        id: 'swda',
        name: 'SWDA',
        isin: 'IE00B4L5Y983',
        market: 'XMIL',
        ticker: 'SWDA',
        symbol: '',
        provider: 'manual',
        assetClass: 'Azionario',
        region: 'Mondo',
      },
    ],
    plans: [
      {
        id: 'plan',
        portfolio: 'p',
        instrument: 'swda',
        amount: 10000,
        fees: 150,
        start: '2024-01-10',
        end: '2024-01-31',
      },
    ],
  }
  validate(d)
  const plan = investible(d, start, 60, account, 1000)
  expect(plan.budget).toBe(16000)
  expect(plan.accounts[0].minimum.available).toBe(29850)
  expect(plan.accounts[1].minimum.available).toBe(30000)
  expect(plan.amount).toBe(58850)
})
test('closed funds reject retroactive changes but accept later releases and stop dates', () => {
  const d = fixture()
  d.funds![0].monthly = { start: '2024-01-31', amount: 3000 }
  d.closings = [closing(d, '2024-01')]
  const next = structuredClone(d)
  next.funds![0].changes = [{ date: '2024-02-01', value: -1000 }]
  next.funds![0].monthly!.end = '2024-01-31'
  checkClosingUpdate(d, next)
  next.funds![0].initial++
  expect(() => checkClosingUpdate(d, next)).toThrow(/consolidato/)
  next.funds![0].initial = 0
  next.funds![0].changes = [{ date: start, value: -1 }]
  expect(() => validate(next)).toThrow(/insufficiente/)
})

test('future planned purchases consume the linked reserve when due and preserve past confirmed cash', () => {
  const d = fixture()
  d.moves = [
    {
      id: 'buy',
      account,
      start: '2024-01-21',
      value: -10000,
      name: 'Albergo',
      category: 'Vacanze',
      status: 'planned',
    },
    {
      id: 'bonus',
      account,
      start,
      value: 5000,
      name: 'Bonus',
      category: 'Entrate',
      frequency: 'monthly',
      estimated: true,
    },
  ]
  d.funds![0].changes = [{ date: '2024-01-21', move: 'buy', value: -10000 }]
  validate(d)
  const plan = investible(d, '2024-01-20', 30, account)
  expect(plan.amount).toBe(75000)
  expect(plan.accounts[0].points.at(-1)).toMatchObject({ available: 75000, balance: 95000, funds: 10000 })
})
