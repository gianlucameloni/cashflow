import type { Card, CardTerms, Data, Move } from './types'
import { cardAt, dateKey, local, occurrences, onDay, shift, uid } from './model'

// The first eligible account is also the default in several editors.
export function replaceOrAppend<T>(items: T[], next: T, matches: (item: T) => boolean): T[] {
  const index = items.findIndex(matches)
  return index < 0 ? [...items, next] : items.with(index, next)
}

export function updateById<T extends { id: string }>(items: T[], next: T, remove = false): T[] {
  if (remove) return items.filter((item) => item.id !== next.id)
  return replaceOrAppend(items, next, (item) => item.id === next.id)
}

// The opening debt can predate the current statement. Suggest the first
// collection on or after activation, independently of new purchases.
export function firstDebit(start: string, pay: number) {
  if (!start || !Number.isInteger(pay) || pay < 1 || pay > 31) return ''
  const month = start.slice(0, 7)
  const due = onDay(month, pay)
  return due >= start ? due : onDay(shift(month, 1), pay)
}

// Only financial conditions are versioned. Later scheduled changes stay intact.
export function updateCardTerms(card: Card, next: CardTerms): Card {
  const { start, ...terms } = next
  if (start === card.start) return { ...card, ...terms }
  const current = cardAt(card, start)
  if (
    current.account === next.account &&
    current.close === next.close &&
    current.pay === next.pay &&
    current.limit === next.limit &&
    current.stamp?.amount === next.stamp?.amount &&
    current.stamp?.threshold === next.stamp?.threshold
  )
    return card
  const kept = (card.changes ?? []).filter((t) => t.start !== start)
  return { ...card, changes: [...kept, next].sort((a, b) => a.start.localeCompare(b.start)) }
}

// A change effective between two charges must not invent a charge on that day.
// Paused schedules retain their dates and stay paused in the new segment.
export function effectiveOccurrence(item: Move, date: string) {
  return occurrences({ ...item, paused: false, status: 'confirmed' }, date, item.end ?? '2199-12-31', 1)[0]
}

export type Scope = 'one' | 'future' | 'series'
export function before(date: string) {
  const d = local(date)
  d.setDate(d.getDate() - 1)
  return dateKey(d)
}

export function asSingle(move: Move, date: string): Move {
  const { frequency, interval, end, skip, paused, pausedFrom, anchorDay, ...base } = move
  return { ...base, start: date, id: uid() }
}

// Keep the original recurrence as a source of truth. Materialize only changed occurrences.
export function replaceOccurrence(
  moves: Move[],
  move: Move,
  date: string,
  scope: Scope,
  next?: Move,
): Move[] {
  return moves.flatMap((item) => {
    if (item.id !== move.id) return [item]
    if (!item.frequency || scope === 'series') return next ? [next] : []
    if (scope === 'one') {
      const series = { ...item, skip: Array.from(new Set([...(item.skip ?? []), date])) }
      return next ? [series, asSingle(next, next.start)] : [series]
    }
    const result: Move[] =
      date === item.start ? [] : [{ ...item, end: before(date), skip: item.skip?.filter((d) => d < date) }]
    if (next) {
      const anchorDay =
        next.start === date && item.frequency === next.frequency
          ? (item.anchorDay ?? Number(item.start.slice(-2)))
          : undefined
      result.push({ ...next, id: uid(), anchorDay, skip: item.skip?.filter((d) => d >= date) })
    }
    return result
  })
}

export function categoryNames(data: Data): string[] {
  const names = new Set<string>()
  for (const category of data.categories) names.add(category.name)
  for (const move of data.moves) {
    if (move.category) names.add(move.category)
    for (const split of move.splits ?? []) names.add(split.category)
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'it'))
}

export function suggest(data: Data, name: string) {
  return data.rules.find((r) => name.toLowerCase().includes(r.match.toLowerCase()))
}

export function addCategories(data: Data, names: string[]) {
  const extra = [...new Set(names)].filter((n) => n && !data.categories.some((c) => c.name === n))
  return {
    ...data,
    categories: [...data.categories, ...extra.map((name) => ({ name, color: '#0d9488', icon: '🏷️' }))],
  }
}

export function renameCategory(data: Data, from: string, to: Data['categories'][number]): Data {
  const rename = (s: string) =>
    s === from || s.startsWith(from + ' / ') ? to.name + s.slice(from.length) : s
  const renameFilter = (r: Data['reports'][number]) => ({
    ...r,
    filters: r.filters.category ? { ...r.filters, category: rename(r.filters.category) } : r.filters,
  })
  return {
    ...data,
    categories: data.categories.map((c) => (c.name === from ? to : { ...c, name: rename(c.name) })),
    moves: data.moves.map((m) => ({
      ...m,
      category: rename(m.category),
      splits: m.splits?.map((s) => ({ ...s, category: rename(s.category) })),
    })),
    rules: data.rules.map((r) => ({ ...r, category: rename(r.category) })),
    budgets: data.budgets.map((b) => ({ ...b, category: rename(b.category) })),
    reports: data.reports.map(renameFilter),
    ...(data.ledgerFilters && { ledgerFilters: data.ledgerFilters.map(renameFilter) }),
  }
}
