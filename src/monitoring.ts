import type { Data } from './types'

// The setup reference date only supplies defaults. Each instrument has its own opening date.
export function cashStart(data: Data, instrument?: string) {
  if (instrument) return [...data.accounts, ...data.cards].find((a) => a.id === instrument)?.start
  return earliest(data.accounts.map((a) => a.start))
}

export function earliest(dates: (string | undefined)[]) {
  return dates.reduce<string | undefined>((first, d) => (d && (!first || d < first) ? d : first), undefined)
}

export function wealthStart(data: Data) {
  return earliest([
    cashStart(data),
    ...data.assets.flatMap((a) => a.history.map((h) => h.date)),
    ...(data.invest?.trades.map((t) => t.date) ?? []),
  ])
}

export function observedFrom(requested: string, start?: string) {
  return start && start > requested ? start : requested
}
