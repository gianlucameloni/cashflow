export * from './ledger.js'
import { rawForecast, records } from './ledger.js'
import { hasYield, monetary, plannedYield, project } from './yields.js'
import type { Data, Entry } from './types.js'
export function entries(data: Data, from: string, to: string): Entry[] {
  const result = records(data, from, to)
  if (hasYield(data) && to >= from)
    for (const e of project(data, to).events) {
      if (e.date >= from && monetary(e) && !e.matched)
        result.push({ item: plannedYield(e), date: e.date, sum: e.sum, account: e.account })
    }
  return result
}
export function forecast(data: Data, month: string, accountId = '', actualOnly = false) {
  const result = rawForecast(data, month, accountId, actualOnly)
  if (!hasYield(data)) return result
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
    if (!e.date.startsWith(month) || e.matched || (actualOnly && monetary(e))) continue
    if (accountId && e.account !== accountId && !(e.kind === 'release' && e.source === accountId)) continue
    const row = result.rows[+e.date.slice(-2) - 1]
    const sum = monetary(e) ? e.sum : 0
    row.events.push({ name: e.name, date: e.date, account: e.account, sum, yieldEvent: e })
    if (sum > 0) result.income += sum
    else result.expense -= sum
  }
  return result
}
