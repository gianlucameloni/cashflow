import type { Account, Row } from './types.js'

export function freeAt(row: Row, id: string) {
  return row.free?.[id] ?? row.balances[id]
}

// A low but positive balance earlier in the period must not mask a later shortfall.
export function liquidityWarnings(a: Account, rows: Row[]) {
  const warnings: { date: string; free: number; shortfall: boolean; detail?: string }[] = []
  if (a.archived) return warnings
  for (const row of rows) {
    if (row.date < a.start) continue
    const free = freeAt(row, a.id)
    if (free < 0) {
      const charges = row.events.filter((e) => e.account === a.id && e.sum < 0)
      const first = charges[0]
      const detail =
        charges.length > 1
          ? charges.length + ' uscite previste'
          : first?.yieldEvent?.kind === 'stamp'
            ? 'Bollo'
            : first?.yieldEvent?.kind === 'fee'
              ? 'Commissioni'
              : first?.name
      warnings.push({ date: row.date, free, shortfall: true, detail })
      break
    }
    if (!warnings.length && free < (a.min ?? 0)) warnings.push({ date: row.date, free, shortfall: false })
  }
  return warnings
}
