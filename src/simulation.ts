import { reservedByDay } from './funds'
import { budgetSummary, dayCount, matches, offsetDays, periodRange, splitEntries, sum } from './analytics'
import { entries, forecast, onDay, shift } from './model'
import type { Account, Data, Row } from './types'
import { hasYield, project } from './yields'

export const horizons = [1, 3, 6, 12, 24]
export const maturity = (start: string, months: number) =>
  onDay(shift(start.slice(0, 7), months), +start.slice(-2))

export type Assumptions = {
  margin: number
  budgetShare: number
  uplift: number
  uncertainShare: number
}

// Budgets apply to the entire household. The user chooses which share to fund from this account.
export function budgetReserves(data: Data, from: string, to: string) {
  const relevant = data.budgets.filter(
    (b) => periodRange(b.month).to >= from && periodRange(b.month).from <= to,
  )
  if (!relevant.length) return []
  const first = data.budgets.map((b) => periodRange(b.month).from).sort()[0]
  const last = relevant
    .map((b) => periodRange(b.month).to)
    .sort()
    .at(-1)!
  const lines = splitEntries(entries(data, first, last))
  const result: { month: string; category: string; value: number }[] = []
  // Narrow envelopes take precedence. An ancestor only adds its uncovered remainder.
  // A monthly plan takes precedence over overlapping annual targets.
  for (const b of relevant.sort(
    (a, b) => b.month.length - a.month.length || b.category.length - a.category.length,
  )) {
    const { month, category } = b
    const planned = month.length === 7 ? month : month + '-01'
    // Future periods assume the current residual gets used, so do not roll it over twice.
    const envelope = planned > from.slice(0, 7) ? { ...b, rollover: false } : b
    const { remaining } = budgetSummary(envelope, data.budgets, lines, from)
    const covered = sum(
      result.filter((r) => r.month.startsWith(month) && matches(r.category, category)),
      (r) => r.value,
    )
    let value = remaining - covered
    // A broad monthly allocation can also cover a narrow annual goal. Attribute
    // that portion to this category once before checking its siblings.
    if (month.length === 4)
      for (const r of result.slice()) {
        if (value <= 0) break
        if (
          r.month.length === 7 &&
          r.month.startsWith(month) &&
          r.category !== category &&
          matches(category, r.category)
        ) {
          const assigned = Math.min(value, r.value)
          r.value -= assigned
          value -= assigned
          if (assigned > 0) result.push({ month: r.month, category, value: assigned })
        }
      }
    if (value > 0) result.push({ month, category, value })
  }
  return result.filter((r) => r.value > 0)
}

export function simulationBase(data: Data, account: string, start: string) {
  const to = offsetDays(maturity(start, 24), -1)
  // Interest earned by the liquidity being removed cannot fund the same lock.
  // Already reconciled amounts live in moves and remain in the forecast.
  const conservative = { ...data, rates: data.rates?.filter((r) => r.account !== account) }
  const actual = forecast(data, start.slice(0, 7), account, true).rows[+start.slice(-2) - 1]
  if (hasYield(conservative)) project(conservative, onDay(to.slice(0, 7), 31))
  const rows: Row[] = []
  for (let m = start.slice(0, 7); m <= to.slice(0, 7); m = shift(m, 1)) {
    rows.push(...forecast(conservative, m).rows.filter((r) => r.date >= start && r.date <= to))
  }
  const reserves = budgetReserves(conservative, start, to)
  const budget = spreadBudget(reserves, start, to)
  const funds = reservedByDay(
    data,
    account,
    rows.map((r) => r.date),
  )
  return { start, rows, budget, reserves, funds, opening: actual.free?.[account] ?? actual.balances[account] }
}

function spreadBudget(reserves: ReturnType<typeof budgetReserves>, start: string, to: string) {
  const budget = new Map<string, number>()
  for (const reserve of reserves) {
    const period = periodRange(reserve.month)
    const from = period.from < start ? start : period.from
    const length = dayCount({ from, to: period.to })
    // Spread only the uncommitted remainder over the remaining days, with cent conservation.
    for (let i = 0; i < length; i++) {
      const d = offsetDays(from, i)
      if (d > to) break
      const allocated =
        Math.floor((reserve.value * (i + 1)) / length) - Math.floor((reserve.value * i) / length)
      budget.set(d, (budget.get(d) ?? 0) + allocated)
    }
  }
  return budget
}

export function capacities(base: ReturnType<typeof simulationBase>, account: Account, scenario: Assumptions) {
  const threshold = Math.max(0, account.min ?? 0) + scenario.margin
  let reserved = 0,
    extra = 0,
    excluded = 0
  const days = base.rows.map((r) => {
    reserved += base.budget.get(r.date) ?? 0
    for (const event of r.events) {
      if (event.account !== account.id || event.yieldEvent || event.entry?.item.to) continue
      const m = event.entry?.item
      if (m?.kind === 'adjustment') continue
      const uncertain = m?.status === 'planned' || m?.estimated
      if (r.date === base.start && !uncertain) continue
      if (event.sum > 0 && uncertain) excluded += event.sum
      if (event.sum < 0) extra -= event.sum
    }
    const balance = r.free?.[account.id] ?? r.balances[account.id]
    const budget = Math.round((reserved * scenario.budgetShare) / 100)
    const stress =
      Math.round((extra * scenario.uplift) / 100) +
      Math.round((excluded * (100 - scenario.uncertainShare)) / 100)
    const funds = base.funds.get(r.date) ?? 0
    const free = balance - budget - stress - funds
    const floor = r.date === base.start ? Math.min(base.opening - funds, free) : free
    return { date: r.date, balance, free, floor, budget, stress, funds }
  })
  return horizons.map((months) => {
    const end = maturity(base.start, months)
    const points = days.filter((d) => d.date < end)
    const minimum = points.reduce((a, b) => (a.floor <= b.floor ? a : b))
    return { months, end, points, minimum, threshold, capacity: Math.max(0, minimum.floor - threshold) }
  })
}

// Estimate the marginal return forgone when moving money from the chosen account.
// Compare the same ledger twice, with a temporary non-interest-bearing allocation.
export function forgone(data: Data, account: string, start: string, end: string, principal: number) {
  if (
    !principal ||
    (!data.rates?.some((r) => r.account === account) && !data.duties?.some((d) => d.account === account))
  )
    return 0
  const to = offsetDays(end, -1)
  const without = project(data, to)
  const withLock = project(
    {
      ...data,
      locks: [
        ...(data.locks ?? []),
        {
          id: 'simulation-' + account,
          name: 'Simulazione',
          account,
          start,
          end,
          value: principal,
          rate: 0,
          tax: 0,
          basis: 365,
          interval: 0,
          release: 'none',
          notice: 0,
          paid: 'keep',
          pending: 'keep',
        },
      ],
    },
    to,
  )
  function earned(result: ReturnType<typeof project>) {
    const payouts = result.events.filter(
      (e) => e.source === account && e.date >= start && ['interest', 'tax', 'stamp', 'fee'].includes(e.kind),
    )
    const pending = result.days.find((d) => d.account === account && d.date === to)?.accrued ?? 0
    return sum(payouts, (e) => e.sum) + pending
  }
  return Math.round(earned(without) - earned(withLock))
}

export type Offer = { rate: number; tax: number; annualCost: number; fixed: number; basis: 365 | 360 }
export function quote(start: string, end: string, principal: number, offer: Offer) {
  const days = dayCount({ from: start, to: end }) - 1
  const gross = Math.round((principal * days * offer.rate) / (offer.basis * 100))
  const tax = Math.round((gross * offer.tax) / 100)
  const costs = offer.fixed + Math.round((principal * days * offer.annualCost) / (365 * 100))
  return { days, gross, tax, costs, net: gross - tax - costs }
}

export function ladder(start: string, months: number, principal: number, offer: Offer, rates: number[]) {
  const count = rates.length
  return rates.map((rate, i) => {
    const value = Math.floor(principal / count) + (i < principal % count ? 1 : 0)
    const end = maturity(start, Math.ceil((months * (i + 1)) / count))
    return { value, end, ...quote(start, end, value, { ...offer, rate }) }
  })
}

// A withdrawal today must be supportable every day on each source account.
// Household budgets have no intrinsic account, so assign their uncommitted
// balance to exactly one chosen account. Exclude interest on withdrawable cash.
export function investible(data: Data, start: string, horizon: number, budgetAccount: string, margin = 0) {
  const to = offsetDays(start, horizon - 1)
  const active = data.accounts.filter((a) => a.start <= start && !a.archived)
  const actual = forecast(data, start.slice(0, 7), '', true).rows[+start.slice(-2) - 1]
  const conservative = {
    ...data,
    rates: [],
    moves: data.moves.flatMap((m) => {
      if (m.value <= 0 || m.to || data.cards.some((c) => c.id === m.account)) return [m]
      if (m.status === 'planned') return []
      // A confirmed estimate from a previous period is already in cash.
      if (!m.estimated || (m.end && m.end < start)) return [m]
      if (m.start >= start) return []
      return [{ ...m, end: offsetDays(start, -1) }]
    }),
  }
  const envelopes = budgetReserves(conservative, start, to)
  const daily = spreadBudget(envelopes, start, to)
  const rows: Row[] = []
  const pending = new Map<string, number>()
  for (let m = start.slice(0, 7); m <= to.slice(0, 7); m = shift(m, 1)) {
    const plan = forecast(conservative, m)
    rows.push(...plan.rows.filter((r) => r.date >= start && r.date <= to))
    if (m === to.slice(0, 7)) {
      // Reserve purchases due after the horizon, not future purchases in
      // the remainder of this month. In-horizon bills are already in cash.
      for (const b of plan.bills.filter((b) => b.date > to)) {
        const value =
          b.lines.length || b.opening
            ? (b.opening && b.card.start <= to ? -b.opening : 0) +
              sum(
                b.lines.filter((e) => e.date <= to),
                (e) => e.sum,
              )
            : b.close <= to
              ? b.sum
              : 0
        if (value < 0) pending.set(b.card.account, (pending.get(b.card.account) ?? 0) - value)
      }
    }
  }
  const accounts = active.map((account) => {
    const funds = reservedByDay(
      data,
      account.id,
      rows.map((r) => r.date),
    )
    const opening = actual.free?.[account.id] ?? actual.balances[account.id]
    const threshold = Math.max(0, account.min ?? 0)
    let budget = 0
    const points = rows.map((r) => {
      if (account.id === budgetAccount) budget += daily.get(r.date) ?? 0
      const balance = r.free?.[account.id] ?? r.balances[account.id]
      const protectedAmount = funds.get(r.date) ?? 0
      const deferred = r.date === to ? (pending.get(account.id) ?? 0) : 0
      const room = balance - budget - protectedAmount - deferred - threshold
      const available = r.date === start ? Math.min(room, opening - protectedAmount - threshold) : room
      return { date: r.date, balance, funds: protectedAmount, threshold, budget, deferred, available }
    })
    const minimum = points.reduce((a, b) => (a.available <= b.available ? a : b))
    return { account, opening, points, minimum }
  })
  const total = sum(accounts, (a) => a.minimum.available)
  const deficit = sum(accounts, (a) => Math.max(0, -a.minimum.available))
  return {
    accounts,
    start,
    to,
    deficit,
    total,
    margin,
    amount: Math.max(0, total - margin),
    budget: sum([...daily.values()], (n) => n),
  }
}
