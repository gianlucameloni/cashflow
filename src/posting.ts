import type { Data, Move } from './types.js'

export type Posting = {
  date?: string
  days?: number
  weekdays?: boolean
  arrival?: string
  origin?: 'manual' | 'bank'
  byBooking?: boolean
}
export type BookingRule = {
  outgoing: 'pending' | 'confirmed'
  incoming: 'pending' | 'confirmed'
  days?: number
  weekdays?: boolean
  remind?: number
  byBooking?: boolean
}
export type BookingSettings = {
  defaults: BookingRule
  instruments: Record<string, BookingRule>
  preferred?: string
  sources?: import('./defaults.js').DefaultSources
  suggest?: boolean
}
export const immediate: BookingRule = { outgoing: 'confirmed', incoming: 'confirmed' }
export function ruleFor(data: Data, id: string) {
  return data.booking?.instruments[id] ?? data.booking?.defaults ?? immediate
}

// Pure calendar arithmetic. A saved delay belongs to the occurrence, not to today's settings.
export function afterDays(date: string, days: number, weekdays = false) {
  if (!date || !days || !Number.isInteger(days) || days < 0 || days > 365) return date
  const d = new Date(date + 'T12:00Z')
  if (!Number.isFinite(d.getTime())) return date
  if (!weekdays) d.setUTCDate(d.getUTCDate() + days)
  else
    while (days > 0) {
      d.setUTCDate(d.getUTCDate() + 1)
      if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days--
    }
  return d.toISOString().slice(0, 10)
}
export function bookingDate(m: Move, date: string) {
  const p = m.posting
  if (p?.date) return p.date
  if (m.status !== 'pending') return date
  return p?.days === undefined ? undefined : afterDays(date, p.days, p.weekdays)
}
export function stateAt(m: Move, date: string, now: string): NonNullable<Move['status']> {
  if (m.status === 'cancelled' || m.status === 'planned') return m.status
  if (date > now) return 'planned'
  const due = bookingDate(m, date)
  return due && due <= now ? 'confirmed' : 'pending'
}
export function changeState(m: Move, date: string, status: Move['status'], now: string): Move {
  if (!status || (status === m.status && status !== 'pending')) return m
  const posting: Posting = { byBooking: m.posting?.byBooking, arrival: m.posting?.arrival }
  if (status === 'confirmed' && (m.status === 'pending' || m.posting?.date)) {
    posting.date = date > now ? date : now
    posting.origin = 'manual'
    if (posting.arrival && posting.arrival < posting.date) posting.arrival = posting.date
  }
  // An explicit return to pending never reuses a timer that already fired.
  return { ...m, status, posting: Object.values(posting).some((v) => v !== undefined) ? posting : undefined }
}
