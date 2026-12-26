import { book, cents, gross, units as shares, scale, type Invest, type Quote } from './invest.js'
import { dayCount, group, offsetDays } from './analytics.js'

type Flow = { date: string; value: number }

// Investor signs. Solve in log(1 + rate), so the lower bound never crosses -100%.
// Suppress ambiguous roots and extreme extrapolations.
export function xirr(flows: Flow[]) {
  const net = [...group(flows, (f) => f.date)]
    .map(([date, list]) => ({
      date,
      value: list.reduce((n, f) => n + f.value, 0),
    }))
    .filter((f) => f.value)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (net.length < 2 || net[0].value >= 0 || net.at(-1)!.value <= 0) return
  const start = net[0].date
  const years = net.map((f) => (dayCount({ from: start, to: f.date }) - 1) / 365)
  if (years.at(-1)! < 1) return
  let balance = 0
  for (const f of net) {
    if (balance > 0 && f.value < 0) return
    balance += f.value
  }
  const npv = (r: number) => net.reduce((v, f, i) => v + f.value * Math.exp(-r * years[i]), 0)
  let lo = -10,
    hi = 10
  if (!(npv(lo) >= 0 && npv(hi) <= 0)) return
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (npv(mid) > 0) lo = mid
    else hi = mid
  }
  return Math.expm1((lo + hi) / 2)
}

export function performanceSeries(invest: Invest, from: string, to: string, benchmark = '') {
  const before = offsetDays(from, -1)
  const trades = group(
    invest.trades.filter((t) => t.date >= from && t.date <= to),
    (t) => t.date,
  )
  const quotes = group(
    invest.quotes.filter((q) => q.date <= to),
    (q) => (q.date < from ? before : q.date),
  )
  const dates = [...new Set([before, to, ...trades.keys(), ...quotes.keys()])].sort()
  const latest = new Map<string, Quote>()
  const price = (id: string, date: string) => {
    const q = latest.get(id)
    return q && dayCount({ from: q.date, to: date }) <= 8 ? q.price : undefined
  }
  // Carry quantities forward by broker, rounding each position separately as in book().
  const holdings = new Map<string, { instrument: string; quantity: number }>()
  function change(portfolio: string, instrument: string, delta: number) {
    const key = portfolio + ':' + instrument
    const quantity = (holdings.get(key)?.quantity ?? 0) + delta
    if (quantity) holdings.set(key, { instrument, quantity })
    else holdings.delete(key)
  }
  for (const row of book(invest, before)) change(row.portfolio, row.instrument, shares(row.quantity))
  const flows: Flow[] = []
  const observations = new Set<string>()
  const months = new Map<string, number | undefined>()
  let fees = 0,
    tax = 0,
    dividends = 0,
    contributions = 0
  let units = 1,
    high = 1,
    drawdown = 0
  let previous: number | undefined
  let lastDate = before
  let firstPrice: number | undefined
  let benchmarkReturn: number | undefined
  let valid = true,
    knownCapital = true,
    regular = true,
    active = false
  const points = dates.map((date) => {
    for (const q of quotes.get(date) ?? [])
      if (q.date > (latest.get(q.instrument)?.date ?? '')) latest.set(q.instrument, q)
    const events = trades.get(date) ?? []
    let deposits = 0,
      withdrawals = 0,
      costs = 0
    for (const t of events) {
      if (t.kind !== 'dividend') {
        const direction = t.kind === 'sell' || t.kind === 'transfer' ? -1 : 1
        change(t.portfolio, t.instrument, direction * shares(t.quantity))
        if (t.kind === 'transfer') change(t.to!, t.instrument, shares(t.quantity))
      }
      fees += t.fees
      tax += t.tax
      costs += t.fees + t.tax
      if (t.kind === 'opening') {
        // Historical cost is not the market value on the tracking start date.
        const initial = price(t.instrument, date)
        if (!initial) knownCapital = false
        else deposits += cents(t.quantity, initial)
      }
      if (t.kind === 'buy') deposits += gross(t)
      if (t.kind === 'sell') withdrawals += gross(t)
      if (t.kind === 'dividend') {
        dividends += gross(t) - t.tax - t.fees
        withdrawals += gross(t)
      }
    }
    let total = 0,
      quoted = true
    for (const row of holdings.values()) {
      if (!row.quantity) continue
      const p = price(row.instrument, date)
      if (!p) quoted = false
      else total += cents(row.quantity / scale, p)
    }
    const value = quoted ? total : undefined
    if (date === before) {
      if (value === undefined) knownCapital = false
      deposits = value ?? 0
      active = !!value
    } else {
      const base = (previous ?? 0) + deposits
      if (base || value || withdrawals || costs || previous === undefined || !quoted) {
        const month = date.slice(0, 7)
        if (previous && dayCount({ from: lastDate, to: date }) > 8) {
          regular = false
          if (deposits) valid = false
          if (!lastDate.startsWith(month)) {
            months.set(month, undefined)
            months.set(lastDate.slice(0, 7), undefined)
          }
        }
        // Contributions are treated as start-of-day, distributions and costs as end-of-day.
        const factor =
          base && previous !== undefined && quoted && knownCapital
            ? (total + withdrawals - costs) / base
            : undefined
        if (factor === undefined || factor < 0) {
          valid = false
          months.set(month, undefined)
        } else {
          if (
            previous &&
            (events.some((t) => t.kind === 'sell') ||
              [...holdings.values()].some((row) => latest.get(row.instrument)?.date === date))
          )
            observations.add(month)
          units *= factor
          high = Math.max(high, units)
          drawdown = Math.min(drawdown, units / high - 1)
          if (!months.has(month)) months.set(month, 1)
          const prior = months.get(month)
          if (prior !== undefined) months.set(month, prior * factor)
        }
      }
    }
    if (!active && (deposits || total)) active = true
    if (active && !flows.length) firstPrice = price(benchmark, date)
    const currentPrice = price(benchmark, date)
    benchmarkReturn = firstPrice && currentPrice ? currentPrice / firstPrice - 1 : undefined
    if (active) flows.push({ date, value: withdrawals - deposits - costs })
    contributions += deposits - withdrawals + costs
    previous = value
    lastDate = date
    return { date, value, contributions: knownCapital ? contributions : undefined }
  })
  const terminal = points.at(-1)!.value
  if (terminal !== undefined) flows.push({ date: to, value: terminal })
  for (const month of months.keys()) if (!observations.has(month)) months.set(month, undefined)
  const measured = valid && observations.size > 0 && knownCapital && Number.isFinite(units)
  return {
    points: points[0].value === 0 ? points.slice(1) : points,
    fees,
    tax,
    dividends,
    xirr: knownCapital && terminal !== undefined ? xirr(flows) : undefined,
    twr: measured ? units - 1 : undefined,
    drawdown: measured && regular ? drawdown : undefined,
    benchmarkReturn,
    months,
  }
}

export function allocate(values: number[], targets: number[], deposit: number) {
  if (
    !Number.isSafeInteger(deposit) ||
    deposit < 0 ||
    values.length !== targets.length ||
    targets.some((t) => !Number.isInteger(t) || t < 0) ||
    targets.reduce((a, b) => a + b, 0) !== 10000
  )
    return
  const total = values.reduce((a, b) => a + b, deposit)
  const gaps = values.map((value, i) => Math.max(0, (total * targets[i]) / 10000 - value))
  const sum = gaps.reduce((a, b) => a + b, 0)
  const raw = gaps.map((gap) => (sum ? (deposit * gap) / sum : 0))
  const parts = raw.map(Math.floor)
  let remaining = deposit - parts.reduce((a, b) => a + b, 0)
  const order = raw.map((v, i) => ({ i, fraction: v - parts[i] })).sort((a, b) => b.fraction - a.fraction)
  for (const { i } of order) if (remaining-- > 0) parts[i]++
  return parts
}
