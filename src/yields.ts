import { book, type Portfolio } from './invest.js'
import { periodStart } from './duty.js'
import { bookingDate } from './posting.js'
import { offsetDays } from './analytics.js'
import { onDay, shift, today, rawForecast } from './ledger.js'
import type { Data, Move } from './types.js'
import type {
  Duty,
  Exit,
  Lock,
  Projection,
  StampPart,
  Rate,
  RateBase,
  YieldDay,
  YieldEvent,
} from './yieldTypes.js'

const span = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
const yearDays = (day: string) =>
  new Date(Date.UTC(+day.slice(0, 4), 1, 29)).getUTCMonth() === 1 ? 366 : 365
const denominator = (term: RateBase, date: string) => (term.basis === 'actual' ? yearDays(date) : term.basis)
const round = (n: number) => Math.round(n + 1e-8)
const tax = (gross: number, term: RateBase) => round((gross * term.tax) / 100)
const net = (gross: number, term: RateBase) => round(gross) - tax(round(gross), term)
export function freeYield(term: Rate, balance: number) {
  const base = Math.min(Math.max(0, balance), term.max ?? Infinity)
  if (balance < (term.min ?? 0)) return { annual: 0, eligible: 0 }
  let annual = 0,
    eligible = 0
  const tiers = [{ from: 0, rate: term.rate }, ...(term.tiers ?? [])]
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i]
    if (t.from > base) break
    if (term.mode === 'threshold') {
      annual = (base * t.rate) / 100
      eligible = t.rate ? base : 0
    } else {
      const size = Math.min(base, tiers[i + 1]?.from ?? base) - t.from
      if (t.rate) eligible += size
      annual += (size * t.rate) / 100
    }
  }
  return { annual, eligible }
}
export const historical = (item: Lock, e: Exit) =>
  !!item.opening && offsetDays(e.date, item.notice) < item.opening.date
export const remaining = (item: Lock, asOf?: string) =>
  (item.opening?.remaining ?? item.value) -
  (item.exits ?? []).reduce(
    (s, e) =>
      s +
      ((asOf && offsetDays(e.date, item.notice) > asOf) ||
      (item.opening?.remaining != null && historical(item, e))
        ? 0
        : e.value),
    0,
  )

export function renewedAt(item: Lock, now: string) {
  // The renewal limit is the last permitted start, not a maturity date.
  const span = Date.parse(item.end) - Date.parse(item.start)
  const latestStart =
    Date.parse(item.start) + Math.floor((Date.parse(now) - Date.parse(item.start)) / span) * span
  return item.renew && now >= item.end && (!item.renewUntil || latestStart <= Date.parse(item.renewUntil))
}

export function lockAt(lock: Lock, date: string): Lock {
  const change = lock.changes?.reduce<NonNullable<Lock['changes']>[number] | undefined>(
    (current, next) => (next.date <= date && (!current || current.date < next.date) ? next : current),
    undefined,
  )
  if (!change) return lock
  // Optional charges omitted by JSON serialization must not reappear after saving.
  const { rate, tax, basis, paid, pending, percent, fixed, earlyRate } = change
  return { ...lock, rate, tax, basis, paid, pending, percent, fixed, earlyRate }
}
function advance(term: Lock, start: string, end: string, principal: number) {
  let gross = 0
  for (let d = start; d < end; d = offsetDays(d, 1))
    gross += (principal * term.rate) / 100 / denominator(term, d)
  return round(gross)
}
const coupon = (term: Lock, start: string, i: number) =>
  term.interval > 0 ? onDay(shift(start.slice(0, 7), term.interval * i), +start.slice(-2)) : term.end
// Replay only the current outstanding share before the first balance.
// Earlier coupons and exits are already reflected in the opening balance.
export function openingState(l: Lock) {
  const opening = l.opening
  const exits = new Map(l.exits?.map((e) => [offsetDays(e.date, l.notice), e.value]))
  let i = 1,
    due = coupon(l, l.start, i),
    original = l.value,
    base = l.value,
    pending = 0,
    weighted = 0,
    paid = 0,
    paidGross = 0
  let lastPaid: string | undefined
  if (opening && opening.date > l.start) {
    if (l.interval === -1) {
      paidGross = advance(l, l.start, l.end, original)
      paid = net(paidGross, l)
      lastPaid = l.start
    }
    function reduceBy(value: number) {
      if (!original) return
      const ratio = value / original
      original -= value
      base -= round(base * ratio)
      paid -= round(paid * ratio)
      paidGross -= round(paidGross * ratio)
      pending *= 1 - ratio
      weighted *= 1 - ratio
    }
    for (let d = l.start; d < opening.date; d = offsetDays(d, 1)) {
      const term = lockAt(l, d)
      if (exits.has(d)) reduceBy(exits.get(d)!)
      if (l.interval === -1) continue
      if ((d === due && (!opening.lastPaid || d <= opening.lastPaid)) || d === opening.lastPaid) {
        const n = net(pending, term)
        paid += n
        paidGross += round(pending)
        if (l.compound && l.interval > 0) base += n
        weighted = pending = 0
        lastPaid = d
      }
      if (d === due) due = coupon(l, l.start, ++i)
      weighted += base / denominator(term, d)
      pending += (base * term.rate) / 100 / denominator(term, d)
    }
    if (opening.remaining !== undefined && opening.remaining < original)
      reduceBy(original - opening.remaining)
    pending = opening.gross ?? pending
    if (opening.paid !== undefined) {
      if (l.compound && l.interval > 0) base += opening.paid - paid
      paid = opening.paid
    }
  }
  return { base, original, paid, paidGross, pending, weighted, i, due, lastPaid, exits }
}
// An early exit takes its proportional share of principal, coupons and accrued interest.
function settle(l: Lock, value: number, paidNet: number, pending: number, principal: number) {
  const recovery = l.paid === 'recover' ? Math.max(0, paidNet) : 0
  const penalty = round((l.fixed ?? 0) + (value * (l.percent ?? 0)) / 100)
  const gross =
    l.pending === 'lose'
      ? 0
      : round(l.pending === 'reprice' ? (principal * (l.earlyRate ?? 0)) / 100 : pending)
  return { recovery, penalty, gross, net: paidNet + net(gross, l) - recovery - penalty }
}
export function exitQuote(l: Lock, exit: Exit) {
  const date = offsetDays(exit.date, l.notice)
  const opening = openingState(l)
  const fraction = exit.value / opening.original
  function quote(until: string, early: boolean) {
    let base = round(opening.base * fraction),
      due = opening.due,
      i = opening.i,
      paid = round(opening.paid * fraction)
    let gross = opening.pending * fraction,
      weighted = opening.weighted * fraction,
      paidGross = round(opening.paidGross * fraction)
    if (l.interval === -1) {
      if (!l.opening) {
        paidGross = advance(l, l.start, l.end, base)
        paid = net(paidGross, l)
      }
    } else {
      for (let d = l.opening?.date ?? l.start; d < until; d = offsetDays(d, 1)) {
        const term = lockAt(l, d)
        if (d === due) {
          const n = net(gross, term)
          paid += n
          paidGross += round(gross)
          if (l.compound) base += n
          gross = weighted = 0
          due = coupon(l, l.start, ++i)
        }
        weighted += base / denominator(term, d)
        gross += (base * term.rate) / 100 / denominator(term, d)
      }
    }
    const term = lockAt(l, until)
    const s = early
      ? settle(term, exit.value, paid, gross, weighted)
      : { gross: round(gross), net: paid + net(gross, term), recovery: 0, penalty: 0 }
    return { ...s, gross: s.gross + paidGross }
  }
  return { date, ...quote(date, true), fullNet: quote(l.end, false).net }
}
const names = {
  interest: 'Interessi lordi',
  tax: 'Ritenuta',
  fee: 'Commissioni',
  stamp: 'Bollo',
  penalty: 'Penale',
  recovery: 'Recupero interessi',
  lock: 'Capitale vincolato',
  release: 'Capitale svincolato',
  renew: 'Rinnovo vincolo',
}
export function lockStatus(l: Lock, now: string) {
  if (now < l.start) return 'In programma'
  const released = (l.exits ?? [])
    .filter((e) => offsetDays(e.date, l.notice) <= now)
    .reduce((s, e) => s + e.value, 0)
  if (released === l.value) return 'Svincolato'
  if (renewedAt(l, now)) return 'Rinnovo previsto'
  return now >= l.end ? 'Scaduto' : 'Attivo'
}
// Nominal capital still locked today. A lock that has not started yet has none to show.
export function lockedToday(l: Lock, now: string) {
  if ((l.opening?.date ?? l.start) > now) return
  return now >= l.end && !renewedAt(l, now) ? 0 : remaining(l, now)
}
export const monetary = (e: YieldEvent) => !['lock', 'release', 'renew'].includes(e.kind)
export function plannedYield(e: YieldEvent): Move {
  return {
    id: e.key,
    name: e.name,
    account: e.account,
    start: e.date,
    value: e.sum,
    category: e.kind === 'interest' ? 'Interessi' : ['tax', 'stamp'].includes(e.kind) ? 'Imposte' : 'Finanza',
    kind: e.sum > 0 ? 'income' : 'expense',
    status: 'planned',
  }
}
type Emit = (
  term: Lock | Rate | Duty | Portfolio,
  kind: YieldEvent['kind'],
  amount: number,
  account?: string,
  ref?: string,
  stampParts?: StampPart[],
) => number
function credit(emit: Emit, term: RateBase, gross: number, ref = '') {
  const amount = round(gross)
  return (
    emit(term, 'interest', amount, term.payout, ref) + emit(term, 'tax', -tax(amount, term), term.payout, ref)
  )
}
function contract(initial: Lock) {
  let start = initial.start,
    end = initial.end
  let { base, original, due, i, pending, weighted, paid, exits } = openingState(initial)
  const duration = span(start, end)
  return (date: string, emit: Emit) => {
    if (date < start || !original) return
    const l = lockAt(initial, date)
    const exit = exits.get(date)
    if (exit) {
      const ratio = exit / original
      const s = settle(l, exit, round(paid * ratio), pending * ratio, weighted * ratio)
      const amount = round(base * ratio)
      emit(l, 'release', amount, l.destination, 'exit')
      credit(emit, l, s.gross, 'exit')
      emit(l, 'recovery', -s.recovery, l.payout, 'exit')
      emit(l, 'penalty', -s.penalty, l.account, 'exit')
      paid -= round(paid * ratio)
      pending *= 1 - ratio
      weighted *= 1 - ratio
      original -= exit
      base -= amount
      if (!original) return
    }
    if (date === end || date === due) {
      const amount = credit(emit, l, pending)
      if (l.compound && l.interval > 0) base += amount
      paid += amount
      pending = weighted = 0
      if (date === end) {
        if (!l.renew || (l.renewUntil && date > l.renewUntil)) {
          emit(l, 'release', base, l.destination)
          original = 0
          return
        }
        start = date
        end = offsetDays(start, duration)
        paid = 0
        original = base
        i = 0
        emit(l, 'renew', base)
      }
      due = coupon(l, start, ++i)
    }
    if (date === start) {
      if (start === l.start) emit(l, 'lock', base)
      if (l.interval === -1) paid = credit(emit, l, advance(l, start, end, base), 'advance')
    }
    const gross = (base * l.rate) / 100 / denominator(l, date)
    if (l.interval !== -1) {
      weighted += base / denominator(l, date)
      pending += gross
    }
    return { base, gross, accrued: net(pending, l), rate: l.rate }
  }
}
function periods<T extends Rate | Duty>(terms: T[]) {
  const list = [...terms].sort((a, b) => a.start.localeCompare(b.start))
  return list.map((t, i) => {
    const next = list[i + 1]
    const end = next && (!t.end || next.start <= t.end) ? offsetDays(next.start, -1) : t.end
    // Retain legacy off-cycle settlements unless this is an explicit dated revision.
    const samePayment =
      next &&
      'rate' in next &&
      'rate' in t &&
      next.tax === t.tax &&
      next.interval === t.interval &&
      (next.payout ?? t.account) === (t.payout ?? t.account) &&
      next.compound === t.compound
    const carry = next && end && offsetDays(end, 1) === next.start && (next.continuation || samePayment)
    return { t, end, settlementEnd: carry ? undefined : end }
  })
}
// The rate or stamp profile in force on a day, with the same rules as the projection.
export const termAt = <T extends Rate | Duty>(terms: T[], date: string) =>
  periods(terms).find(({ t, end }) => date >= t.start && (!end || date <= end))?.t
function closes(t: Pick<Duty, 'start' | 'interval'>, date: string, end?: string) {
  if (date === end) return true
  if (date !== onDay(date.slice(0, 7), 31)) return false
  const m = +date.slice(5, 7)
  const elapsed = (+date.slice(0, 4) - +t.start.slice(0, 4)) * 12 + m - +t.start.slice(5, 7) + 1
  return (12 % t.interval === 0 ? m : elapsed) % t.interval === 0
}
function accountPlan(data: Data, id: string) {
  const rates = periods(data.rates?.filter((r) => r.account === id) ?? [])
  const duties = periods(data.duties?.filter((r) => r.account === id) ?? [])
  const locks = (data.locks ?? []).filter((l) => l.account === id).map((l) => ({ l, run: contract(l) }))
  let parts: StampPart[] = []
  let unpaid = 0,
    total = 0,
    n = 0,
    stamp = 0,
    excluded = 0
  return (date: string, emit: Emit) => {
    let locked = 0,
      gross = 0,
      accrued = 0,
      eligible = 0,
      annual = 0
    for (const { run } of locks) {
      const active = run(date, emit)
      if (!active) continue
      locked += active.base
      gross += active.gross
      accrued += active.accrued
      if (active.rate) {
        eligible += active.base
        annual += (active.base * active.rate) / 100
      }
    }
    return (balance: number, valueBalance: number) => {
      const rate = rates.find(({ t, end }) => date >= t.start && (!end || date <= end))
      if (rate) {
        const { t, settlementEnd } = rate
        const value = freeYield(t, valueBalance - locked - excluded)
        const amount = value.annual / denominator(t, date)
        annual += value.annual
        eligible += value.eligible
        gross += amount
        unpaid += amount + (date === t.start ? (t.carry ?? 0) : 0)
        if (closes(t, date, settlementEnd)) {
          const paid = credit(emit, t, unpaid)
          if (t.compound === false && (!t.payout || t.payout === id)) excluded += paid
          unpaid = 0
        }
        accrued += net(unpaid, t)
      }
      const duty = duties.find(({ t, end }) => date >= t.start && (!end || date <= end))
      if (duty) {
        const { t, end, settlementEnd } = duty
        total += Math.max(0, balance)
        n++
        // Accrue each product's tax pro rata and charge the periodic fee once.
        const settleNow = closes(t, date, settlementEnd)
        if (settleNow || end === date) {
          const average = total / n
          const basis = t.base === 'average' ? average : Math.max(0, balance)
          if (average > (t.threshold ?? 0) && t.kind !== 'bank') {
            const cost = t.kind === 'fixed' ? t.value : (basis * t.value) / 100
            // Earlier days extend only the first stamp. No synthetic balances or backdated fees.
            const observed = offsetDays(date, 1 - n)
            let from = observed === t.start ? (t.firstPeriodStart ?? observed) : observed
            const first = duty === duties[0] && observed === t.start && periodStart(t)
            while (from <= date) {
              const yearEnd = from.slice(0, 4) + '-12-31'
              const to = yearEnd < date ? yearEnd : date
              const days = span(from, to) + 1
              stamp += (cost * days) / yearDays(from)
              parts.push({
                from,
                to,
                days,
                yearDays: yearDays(from),
                basis: t.kind === 'fixed' ? cost : basis,
                rate: t.kind === 'percent' ? t.value : undefined,
                average: t.base === 'average',
                unconfirmed: !!first && first < observed && !t.firstPeriodStart,
              })
              from = offsetDays(to, 1)
            }
          }
          if (settleNow) {
            emit(t, 'stamp', -round(stamp), undefined, '', parts)
            parts = []
            emit(t, 'fee', -(t.fee ?? 0))
            stamp = 0
          }
          n = total = 0
        }
      }
      return {
        account: id,
        date,
        locked,
        gross,
        eligible,
        accrued,
        rate: eligible ? (annual * 100) / eligible : 0,
      }
    }
  }
}
export const hasYield = (data: Data) =>
  !!(
    data.rates?.length ||
    data.locks?.length ||
    data.duties?.length ||
    data.invest?.portfolios.some((p) => p.duty)
  )
function calculate(data: Data, to: string, actualOnly: boolean): Projection {
  const now = today()
  const events: YieldEvent[] = [],
    days: YieldDay[] = []
  const linked = new Map(
    data.moves
      .filter((m) => m.yieldKey && (!m.status || m.status === 'confirmed'))
      .map((m) => [m.yieldKey, m]),
  )
  const byId = new Map(data.accounts.map((a) => [a.id, a]))
  const portfolios = data.invest?.portfolios.filter((p) => p.duty) ?? []
  const plans = data.accounts.map((a) => ({ a, run: accountPlan(data, a.id) }))
  const later = new Map<string, { id: string; sum: number }[]>()
  const adjustments = new Map<string, number>(),
    outstanding = new Map<string, number>()
  function add(id: string, amount: number) {
    adjustments.set(id, (adjustments.get(id) ?? 0) + amount)
  }
  // Adjust value-date balances only, leaving the visible ledger on booking dates.
  const offsets = new Map<string, Map<string, number>>()
  function offset(date: string, id: string, value: number) {
    const changes = offsets.get(date) ?? new Map<string, number>()
    changes.set(id, (changes.get(id) ?? 0) + value)
    offsets.set(date, changes)
  }
  for (const m of data.moves) {
    if (
      m.status === 'cancelled' ||
      (actualOnly && (m.status === 'planned' || m.start > now)) ||
      !byId.has(m.account)
    )
      continue
    const booked = bookingDate(m, m.start)
    if (!booked || (actualOnly && booked > now)) continue
    const vd = m.valueDate ?? booked
    if (m.valueDate && vd !== booked) {
      offset(booked, m.account, -m.value)
      offset(vd, m.account, m.value)
      if (m.to && !m.posting?.arrival) {
        offset(booked, m.to, m.value)
        offset(vd, m.to, -m.value)
      }
    }
    if (m.yieldKey && (!m.status || m.status === 'confirmed') && !m.valueDate) {
      offset(m.start, m.account, -m.value)
      offset(offsetDays(m.start, 1), m.account, m.value)
    }
  }
  const credits = new Map<string, { account: string; sum: number }[]>()
  const valueChanges = new Map<string, number>()
  const first = data.accounts.map((a) => a.start).sort()[0]
  if (!first) return { events, days }
  const limit = actualOnly && to > now ? now : to
  if (first > limit) return { events, days }
  // Expand recurring payments and statements once across the whole projection.
  for (const row of rawForecast(data, first.slice(0, 7), '', actualOnly, limit.slice(0, 7)).rows) {
    const date = row.date
    if (date > to || (actualOnly && date > now)) break
    for (const [id, n] of offsets.get(date) ?? []) valueChanges.set(id, (valueChanges.get(id) ?? 0) + n)
    for (const c of later.get(date) ?? []) outstanding.set(c.id, (outstanding.get(c.id) ?? 0) - c.sum)
    for (const c of credits.get(date) ?? []) add(c.account, c.sum)
    const before = new Map(adjustments)
    const emit: Emit = (t, kind, sum, account = t.account, ref = '', stampParts) => {
      const key = [t.id, date, kind, ref].join(':')
      const candidate = linked.get(key)
      const match =
        candidate && candidate.account === account && (!sum || Math.sign(candidate.value) === Math.sign(sum))
          ? candidate
          : undefined
      if (!sum && !match) return 0
      const name = names[kind] + ' · ' + ('name' in t ? t.name : byId.get(t.account)?.name)
      const event: YieldEvent = {
        key,
        date,
        account,
        source: t.account,
        product: t.id,
        kind,
        sum,
        name,
        matched: match?.id,
        ...(stampParts?.length ? { stampParts } : {}),
      }
      events.push(event)
      if (!monetary(event)) {
        if (kind === 'release' && account !== t.account) {
          add(t.account, -sum)
          before.set(t.account, (before.get(t.account) ?? 0) - sum)
          if ('transferDays' in t && t.transferDays) {
            event.arrival = offsetDays(date, t.transferDays)
            const list = credits.get(event.arrival) ?? []
            list.push({ account, sum })
            credits.set(event.arrival, list)
          } else {
            add(account, sum)
            before.set(account, (before.get(account) ?? 0) + sum)
          }
        }
        return 0
      }
      if (match) {
        if (actualOnly && match.start > date && (kind === 'interest' || kind === 'tax')) {
          outstanding.set(t.account, (outstanding.get(t.account) ?? 0) + sum)
          const changes = later.get(match.start) ?? []
          changes.push({ id: t.account, sum })
          later.set(match.start, changes)
        }
        return match.start <= date ? match.value : 0
      }
      if (!actualOnly) {
        add(account, sum)
        return sum
      }
      if (kind === 'interest' || kind === 'tax')
        outstanding.set(t.account, (outstanding.get(t.account) ?? 0) + sum)
      return 0
    }
    // Principal changes owner on the release date. Settle locks first, then
    // compute free balances on all accounts, regardless of iteration order.
    const closing = plans
      .filter(({ a }) => a.start <= date)
      .map(({ a, run }) => ({ id: a.id, finish: run(date, emit) }))
    const results = closing.map(({ id, finish }) => {
      const opening = row.balances[id] + (before.get(id) ?? 0)
      return finish(opening, opening + (valueChanges.get(id) ?? 0))
    })
    if (portfolios.length && date === onDay(date.slice(0, 7), 31)) {
      let positions: ReturnType<typeof book> | undefined
      for (const p of portfolios) {
        const duty = p.duty!
        if (date < duty.start || !closes(duty, date)) continue
        positions ??= book(data.invest!, date)
        const held = positions.filter((row) => row.portfolio === p.id && row.quantity > 0)
        const basis = held.reduce((total, row) => total + row.value, 0)
        const start = shift(date.slice(0, 7), 1 - duty.interval) + '-01'
        const from = duty.start > start ? (duty.firstPeriodStart ?? duty.start) : start
        const days = span(from, offsetDays(date, 1))
        const part = {
          from,
          to: date,
          days,
          yearDays: yearDays(date),
          basis,
          rate: duty.rate,
          average: false,
          securities: true,
          atCost: held.some((row) => !row.quoteDate),
        }
        const cost = round((((basis * duty.rate) / 100) * days) / part.yearDays)
        emit(p, 'stamp', -cost, p.account, 'portfolio', [part])
      }
    }
    for (const r of results) {
      const balance = row.balances[r.account] + (adjustments.get(r.account) ?? 0)
      days.push({
        ...r,
        balance,
        free: balance - r.locked,
        accrued: r.accrued + (outstanding.get(r.account) ?? 0),
      })
    }
  }
  return { events, days }
}
// UI state uses immutable snapshots. Keep the longest computed prefix per snapshot and mode.
const cache = new WeakMap<Data, Map<string, { to: string; projection: Projection }>>()
export function project(data: Data, to: string, actualOnly = false): Projection {
  const bucket = cache.get(data) ?? new Map()
  cache.set(data, bucket)
  const key = today() + String(actualOnly)
  let stored = bucket.get(key)
  if (!stored || stored.to < to) {
    stored = { to, projection: calculate(data, to, actualOnly) }
    bucket.set(key, stored)
  }
  const p: Projection = stored.projection
  return stored.to === to
    ? p
    : { events: p.events.filter((e) => e.date <= to), days: p.days.filter((d) => d.date <= to) }
}
