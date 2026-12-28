import { stateAt } from './posting.js'
import { book } from './invest.js'
import type { Data, Entry, Asset, Move, Row } from './types.js'
export type Range = { from: string; to: string }

export function offsetDays(key: string, n: number) {
  const d = new Date(key + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function dayCount({ from, to }: Range) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1
}

export function offsetMonth(month: string, n: number) {
  const d = new Date(month.slice(0, 7) + '-01T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 7)
}

export function periodRange(period: string): Range {
  const month = period.length === 4 ? period + '-01' : period
  return { from: month + '-01', to: offsetDays(offsetMonth(month, period.length === 4 ? 12 : 1) + '-01', -1) }
}

function yearAgo(key: string) {
  const month = offsetMonth(key, -12)
  const day = month + key.slice(7)
  return day > periodRange(month).to ? periodRange(month).to : day
}

export function comparePeriod(range: Range, annual: boolean): Range {
  const { from, to } = range
  if (annual) return { from: yearAgo(from), to: yearAgo(to) }
  if (from.endsWith('-01') && to === periodRange(to.slice(0, 7)).to) {
    const months = monthCount(from, to)
    return { from: offsetMonth(from, -months) + '-01', to: offsetDays(from, -1) }
  }
  return { from: offsetDays(from, -dayCount(range)), to: offsetDays(from, -1) }
}

export function monthCount(from: string, to: string) {
  return (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)) + 1
}

export function group<T>(items: T[], key: (t: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = groups.get(k) ?? []
    list.push(item)
    groups.set(k, list)
  }
  return groups
}

export function splitEntries(items: Entry[]) {
  return items.flatMap((e) =>
    e.item.splits?.length
      ? e.item.splits
          .filter((part) => !part.asset)
          .map((part) => ({
            ...e,
            sum: part.value,
            item: { ...e.item, category: part.category },
          }))
      : [e],
  )
}

export function matches(category: string, parent: string) {
  return !parent || category === parent || category.startsWith(parent + ' / ')
}

export const spend = (e: Entry) => (e.item.kind === 'refund' || e.sum < 0 ? -e.sum : 0)
export const income = (e: Entry) => (spend(e) === 0 ? e.sum : 0)
export const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((a, t) => a + value(t), 0)

// Listed occurrences, classified as in reports: no transfers, adjustments,
// asset purchases, cancelled or planned entries.
export function listedTotals(rows: { item: Move; date: string }[], category = '') {
  const lines = splitEntries(
    rows
      .filter(
        ({ item: m }) =>
          !m.to && m.kind !== 'adjustment' && m.status !== 'planned' && m.status !== 'cancelled',
      )
      .map(({ item, date }) => ({ item, date, account: item.account, sum: item.value })),
  ).filter((e) => matches(e.item.category, category))
  return { income: sum(lines, income), spending: sum(lines, spend) }
}

export function within(items: Entry[], range: Range) {
  return items.filter((e) => e.date >= range.from && e.date <= range.to)
}

// Assign each occurrence independently. Keep the ledger date for reporting and booking.
export function budgetIncome(entries: Entry[], period: string, now: string) {
  const lines = entries.flatMap((e) => {
    if (income(e) <= 0) return []
    const month = e.item.nextBudgetMonth ? offsetMonth(e.date, 1) : e.date.slice(0, 7)
    const included = month.startsWith(period)
    if (!included && !e.date.startsWith(period)) return []
    return [{ entry: e, month, included, confirmed: stateAt(e.item, e.date, now) === 'confirmed' }]
  })
  lines.sort((a, b) => a.entry.date.localeCompare(b.entry.date))
  const assigned = lines.filter((l) => l.included)
  const total = sum(assigned, (l) => l.entry.sum)
  const confirmed = sum(assigned.filter((l) => l.confirmed), (l) => l.entry.sum)
  return { lines, total, confirmed, expected: total - confirmed }
}

export function budgetSummary(
  b: Data['budgets'][number],
  budgets: Data['budgets'],
  entries: Entry[],
  now: string,
) {
  const range = periodRange(b.month)
  const relevant = entries.filter((e) => matches(e.item.category, b.category))
  const period = within(relevant, range)
  const actual = (e: Entry) => e.date <= now && e.item.status !== 'planned'
  const spent = sum(period.filter(actual), spend)
  const reserved = sum(period, spend) - spent
  let carried = 0
  if (b.rollover) {
    // Carry only a positive balance, stopping at a gap or a disabled rollover.
    const all = new Map(budgets.filter((x) => x.category === b.category).map((x) => [x.month, x]))
    let current = b
    const history = []
    while (current.rollover) {
      const previous = all.get(
        current.month.length === 4 ? String(+current.month - 1) : offsetMonth(current.month, -1),
      )
      if (!previous) break
      history.push(previous)
      current = previous
    }
    for (const old of history.reverse()) {
      carried = Math.max(0, carried + old.value - sum(within(relevant, periodRange(old.month)), spend))
    }
  }
  const cap = b.value + carried
  const remaining = cap - spent - reserved
  const daysLeft = now < range.from ? dayCount(range) : now > range.to ? 0 : dayCount({ ...range, from: now })
  // Extrapolate only occasional spending. Scheduled items are already in the forecast.
  const variable = sum(
    period.filter((e) => actual(e) && !e.item.frequency),
    spend,
  )
  const elapsed = dayCount(range) - daysLeft + 1
  const extra =
    daysLeft > 1 && now >= range.from ? Math.max(0, Math.round((variable * (daysLeft - 1)) / elapsed)) : 0
  return { cap, spent, carried, reserved, remaining, daysLeft, projected: spent + reserved + extra }
}

export function valuation(asset: Asset, date: string, entries: Entry[] = []) {
  const base = asset.history.reduce<Asset['history'][number] | undefined>(
    (latest, h) => (h.date <= date && (!latest || h.date > latest.date) ? h : latest),
    undefined,
  )
  if (!base) return undefined
  let value = base.value
  for (const entry of entries) {
    if (entry.date <= base.date || entry.date > date || entry.item.status === 'planned') continue
    for (const part of entry.item.splits ?? []) {
      if (part.asset === asset.id) value += asset.debt ? part.value : -part.value
    }
  }
  return { ...base, value }
}

export function wealthAt(assets: Asset[], row: Row, entries: Entry[] = [], invest?: Data['invest']) {
  // Overdrawn accounts are liabilities. A credit balance on a card is an asset.
  const cash = Object.values(row.balances)
  const accountAssets = sum(cash, (x) => Math.max(0, x))
  const overdraft = sum(cash, (x) => Math.max(0, -x))
  const debts =
    (row.pendingCost ?? 0) +
    Math.max(0, row.cardDebt) +
    overdraft +
    sum(
      assets.filter((a) => a.debt),
      (a) => valuation(a, row.date, entries)?.value ?? 0,
    )
  const gross =
    (invest ? sum(book(invest, row.date), (p) => p.value) : 0) +
    accountAssets +
    (row.transit ?? 0) +
    (row.receivable ?? 0) +
    Math.max(0, -row.cardDebt) +
    sum(
      assets.filter((a) => !a.debt),
      (a) => valuation(a, row.date, entries)?.value ?? 0,
    )
  const financial =
    gross -
    debts -
    sum(
      assets.filter((a) => !a.debt && ['Immobile', 'Veicolo', 'Bene materiale'].includes(a.kind)),
      (a) => valuation(a, row.date, entries)?.value ?? 0,
    )
  return { gross, debts, net: gross - debts, financial }
}
