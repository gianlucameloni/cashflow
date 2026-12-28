import type { Duty } from './yieldTypes.js'

// A closing balance needs no pre-monitoring balances. An average or a threshold would.
export function periodStart(t: Duty) {
  if (t.kind !== 'percent' || t.base !== 'closing' || t.threshold || 12 % t.interval || !t.start) return
  return calendarPeriodStart(t.start, t.interval)
}

export function calendarPeriodStart(start: string, interval: number) {
  const month = Number(start.slice(5, 7))
  const first = month - ((month - 1) % interval)
  return start.slice(0, 5) + String(first).padStart(2, '0') + '-01'
}

export function firstPeriod(t: Duty, duties: Duty[]) {
  if (duties.some((other) => other.account === t.account && other.id !== t.id && other.start < t.start))
    return
  const start = periodStart(t)
  return start && start < t.start ? start : undefined
}
