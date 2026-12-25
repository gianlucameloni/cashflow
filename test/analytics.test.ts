import { describe, it, expect } from 'vitest'
import {
  budgetSummary,
  comparePeriod,
  dayCount,
  periodRange,
  splitEntries,
  sum,
  income,
  spend,
  valuation,
  wealthAt,
} from '../src/analytics'
import { blank } from '../src/data'
import { entries, forecast } from '../src/model'
import type { Asset, Entry } from '../src/types'

const line = (date: string, sum: number, category = 'Casa / Affitto'): Entry => ({
  date,
  sum,
  account: 'bank',
  item: { id: 'payment', account: 'bank', name: 'Pagamento', start: date, value: sum, category },
})
describe('calendar comparisons', () => {
  it('handles leap days, unequal months and contiguous partial periods', () => {
    expect(comparePeriod(periodRange('2024-03'), false)).toEqual(periodRange('2024-02'))
    expect(comparePeriod(periodRange('2024-02'), true)).toEqual(periodRange('2023-02'))
    expect(comparePeriod({ from: '2024-03-01', to: '2024-03-03' }, false)).toEqual({
      from: '2024-02-27',
      to: '2024-02-29',
    })
    expect(dayCount(periodRange('2024'))).toBe(366)
    expect(dayCount(periodRange('2024-03'))).toBe(31)
  })
})
describe('budgets', () => {
  const jan = { id: 'j', month: '2025-01', category: 'Casa', value: 10000 }
  const feb = { ...jan, id: 'f', month: '2025-02', rollover: true }
  const mar = { ...feb, id: 'm', month: '2025-03' }
  it('carries only positive balances across consecutive matching category envelopes', () => {
    const lines = [
      line('2025-01-03', -4000),
      line('2025-02-09', -13000),
      line('2025-03-06', -5000),
      line('2025-03-18', -6000),
      line('2025-03-09', -1500, 'Casa vacanze'),
    ]
    expect(budgetSummary(mar, [jan, feb, mar], lines, '2025-03-10')).toMatchObject({
      carried: 3000,
      cap: 13000,
      spent: 5000,
      reserved: 6000,
      remaining: 2000,
      daysLeft: 22,
    })
    expect(budgetSummary(mar, [jan, mar], lines, '2025-03-10').carried).toBe(0)
    expect(budgetSummary(mar, [feb, mar], lines, '2025-03-10').carried).toBe(0)
  })
  it('counts planned movements only once and treats refunds as reductions of expenses', () => {
    const pending = line('2025-03-05', -2500)
    pending.item.status = 'planned'
    const refund = line('2025-03-07', 1000)
    refund.item.kind = 'refund'
    const monthly = line('2025-03-11', -4500)
    monthly.item.frequency = 'monthly'
    expect(budgetSummary(mar, [mar], [pending, refund, monthly], '2025-03-14')).toMatchObject({
      spent: 3500,
      reserved: 2500,
      remaining: 4000,
      projected: 6000,
    })
    expect(income(refund)).toBe(0)
  })
})

describe('net worth and expenses', () => {
  const mortgage: Asset = {
    id: 'debt',
    name: 'Mutuo',
    kind: 'Mutuo',
    debt: true,
    history: [{ date: '2020-01-01', value: 100000 }],
  }
  it('treats principal as a balance change and interest as an expense', () => {
    const d = blank()
    d.accounts = [{ id: 'bank', name: 'Conto', start: '2020-01-01', value: 63000 }]
    d.moves = [
      {
        ...line('2020-01-05', -11000).item,
        splits: [
          { category: 'Mutuo', value: -9000, asset: 'debt' },
          { category: 'Casa / Interessi', value: -2000 },
        ],
      },
    ]
    const rows = forecast(d, '2020-01', '', true).rows
    const movements = entries(d, '2020-01-01', '2020-01-30')
    expect(sum(splitEntries(movements), spend)).toBe(2000)
    expect(wealthAt([mortgage], rows[0], movements)).toMatchObject({
      gross: 63000,
      debts: 100000,
      net: -37000,
    })
    expect(wealthAt([mortgage], rows[4], movements)).toMatchObject({
      gross: 52000,
      debts: 91000,
      net: -39000,
    })
  })
  it('updates portfolios after the latest valuation, skipping earlier, same-day and future contributions', () => {
    const a: Asset = {
      id: 'fund',
      kind: 'Investimento',
      name: 'ETF',
      debt: false,
      history: [
        { date: '2024-03-01', value: 25000 },
        { date: '2024-01-01', value: 12000 },
      ],
    }
    const lines = ['2024-01-05', '2024-03-01', '2024-03-08', '2024-03-16'].map((date) => {
      const item = line(date, -2500)
      item.item.splits = [{ category: 'ETF', asset: 'fund', value: -2500 }]
      return item
    })
    expect(valuation(a, '2023-12-31', lines)).toBeUndefined()
    expect(valuation(a, '2024-03-12', lines)?.value).toBe(27500)
    expect(splitEntries(lines)).toEqual([])
  })
  it('deducts unpaid card purchases once across statement payment', () => {
    const d = blank(),
      start = '2020-01-01'
    d.accounts = [{ id: 'bank', name: 'Conto', start, value: 10000 }]
    d.cards = [{ id: 'visa', name: 'Visa', account: 'bank', start, limit: 80000, close: 10, pay: 15 }]
    d.moves = [{ ...line('2020-01-07', -7000).item, account: 'visa' }]
    const rows = forecast(d, '2020-01', '', true).rows
    expect(wealthAt([], rows[6])).toMatchObject({ gross: 10000, debts: 7000, net: 3000 })
    expect(wealthAt([], rows[14])).toMatchObject({ gross: 3000, debts: 0, net: 3000 })
  })
})
