import { expect, test } from 'vitest'
import { emptyInvest, type Trade } from '../src/invest'
import { allocate, performanceSeries, xirr } from '../src/performanceMath'

const start = '2024-02-28'
const mid = '2024-02-29'
const end = '2024-03-01'
const buy: Trade = {
  id: '1',
  portfolio: 'a',
  instrument: 's',
  date: start,
  kind: 'buy',
  price: 100,
  quantity: 10,
  fees: 0,
  tax: 0,
}
const quote = (date: string, price: number, instrument = 's') => ({
  date,
  price,
  instrument,
  source: 'manual',
})

test('performance isolates contributions, transfer, net distributions and commissions', () => {
  const invest = {
    ...emptyInvest(),
    trades: [
      buy,
      { ...buy, id: '2', date: mid },
      { ...buy, id: '3', date: mid, kind: 'transfer' as const, to: 'b' },
      { ...buy, id: '4', date: end, kind: 'dividend' as const, price: 20, quantity: 0, fees: 100, tax: 400 },
    ],
    quotes: [
      quote(start, 100),
      quote(mid, 110),
      quote(end, 99),
      quote(start, 100, 'bench'),
      quote(end, 105, 'bench'),
    ],
  }
  const report = performanceSeries(invest, start, end, 'bench')
  expect(report.points.at(-1)).toEqual({ date: end, value: 198000, contributions: 198500 })
  expect(report.twr).toBeCloseTo(-0.0025)
  expect(report.drawdown).toBeCloseTo(1995 / 2200 - 1)
  expect(report.benchmarkReturn).toBeCloseTo(0.05)
  expect(report.months.get('2024-02')).toBeCloseTo(1.1)
  expect(report.months.get('2024-03')).toBeCloseTo(1995 / 2200)
  expect(report.dividends).toBe(1500)
  expect(report.xirr).toBeUndefined()
})

test('opening uses market price, not acquisition cost, and missing prices suppress metrics', () => {
  const invest = {
    ...emptyInvest(),
    trades: [{ ...buy, kind: 'opening' as const }],
    quotes: [quote(start, 120), quote('2025-02-27', 132)],
  }
  const result = performanceSeries(invest, start, '2025-02-27')
  expect(result.twr).toBeCloseTo(0.1)
  expect(result.xirr).toBeCloseTo(0.1)
  expect(result.drawdown).toBeUndefined()
  expect(result.months.get('2025-02')).toBeUndefined()
  invest.quotes.shift()
  const unpriced = performanceSeries(invest, start, '2025-02-27')
  expect(unpriced.twr).toBeUndefined()
  expect(unpriced.xirr).toBeUndefined()
  expect(unpriced.points[0].value).toBeUndefined()
  expect(unpriced.points.at(-1)?.contributions).toBeUndefined()
})

test('XIRR discounts dated cash flows and skips ambiguous roots', () => {
  const flows = [
    { date: '2021-01-01', value: -10000 },
    { date: '2022-01-01', value: -10000 },
    { date: '2023-01-01', value: 23100 },
  ]
  expect(xirr(flows)).toBeCloseTo(0.1)
  expect(
    xirr([...flows, { date: '2024-01-01', value: -10000 }, { date: '2025-01-01', value: 5000 }]),
  ).toBeUndefined()
})

test('rebalance uses each cent once and never requires a sale', () => {
  expect(allocate([9500, 500], [5000, 5000], 1000)).toEqual([0, 1000])
  expect(allocate([0, 0], [5000, 5000], 101)).toEqual([51, 50])
  expect(allocate([0, 0], [5000, 5100], 101)).toBeUndefined()
})

test('repeating the last price over a weekend is not a second valuation', () => {
  const result = performanceSeries(
    { ...emptyInvest(), trades: [buy], quotes: [quote(start, 100)] },
    start,
    end,
  )
  expect(result.twr).toBeUndefined()
  expect(result.drawdown).toBeUndefined()
})
