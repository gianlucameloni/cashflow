export * from './ledger.js'
import { rawForecast, records, today } from './ledger.js'
import { hasYield, monetary, plannedYield, project } from './yields.js'
import type { Data, Entry } from './types.js'
export function unsettledYields(data: Data, from: string, to: string) {
  if (!hasYield(data) || to < from) return []
  return project(data, to).events.filter((e) => e.date >= from && monetary(e) && !e.matched)
}

export function entries(data: Data, from: string, to: string): Entry[] {
  const result = records(data, from, to)
  for (const e of unsettledYields(data, from, to))
    result.push({ item: plannedYield(e), date: e.date, sum: e.sum, account: e.account })
  return result
}
export function forecast(data: Data, month: string, accountId = '', actualOnly = false) {
  const result = rawForecast(data, month, accountId, actualOnly)
  if (!hasYield(data)) return reserve(result)
  const projection = project(data, result.rows.at(-1)!.date, actualOnly)
  for (const d of projection.days) {
    if (!d.date.startsWith(month) || (accountId && accountId !== d.account)) continue
    const r = result.rows[+d.date.slice(-2) - 1]
    r.total += d.balance - r.balances[d.account]
    r.balances[d.account] = d.balance
    r.free ??= { ...r.balances }
    r.locked ??= {}
    r.free[d.account] = d.free
    r.locked[d.account] = d.locked
    r.accrued = (r.accrued ?? 0) + d.accrued
  }
  for (const r of result.rows)
    r.available = r.total - Object.values(r.locked ?? {}).reduce((s, n) => s + n, 0)
  for (const e of projection.events) {
    if (e.arrival) {
      if (!accountId || e.source === accountId)
        for (const r of result.rows)
          if (r.date >= e.date && r.date < e.arrival) r.transit = (r.transit ?? 0) + e.sum
      if (
        e.arrival.startsWith(month) &&
        (!accountId || e.account === accountId) &&
        (!actualOnly || e.arrival <= today())
      )
        result.rows[+e.arrival.slice(-2) - 1].events.push({
          name: 'Accredito capitale · ' + e.name,
          date: e.arrival,
          account: e.account,
          sum: 0,
          yieldEvent: e,
        })
    }
    if (!e.date.startsWith(month) || e.matched || (actualOnly && monetary(e))) continue
    if (accountId && e.account !== accountId && !(e.kind === 'release' && e.source === accountId)) continue
    const row = result.rows[+e.date.slice(-2) - 1]
    const sum = monetary(e) ? e.sum : 0
    row.events.push({ name: e.name, date: e.date, account: e.account, sum, yieldEvent: e })
    if (sum > 0) result.income += sum
    else result.expense -= sum
  }
  return reserve(result)
}
function reserve(result: ReturnType<typeof rawForecast>) {
  for (const row of result.rows) {
    if (!row.pending) continue
    row.free ??= { ...row.balances }
    for (const [id, p] of Object.entries(row.pending)) {
      row.free[id] -= p.outgoing
      row.available = (row.available ?? row.total) - p.outgoing
    }
  }
  return result
}
