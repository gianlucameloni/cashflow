import { bookingDate, stateAt } from './posting.js'
import { cashMoves } from './invest.js'
import type { Data, Move, Card, Entry, Bill, Row, Event } from './types.js'
export const pad = (n: number) => String(n).padStart(2, '0')
export const dateKey = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const today = () => dateKey(new Date())
export const local = (key: string) => new Date(key + 'T12:00:00')
export function shift(month: string, delta: number) {
  const d = local(month + '-01')
  d.setMonth(d.getMonth() + delta)
  return dateKey(d).slice(0, 7)
}
export const days = (month: string) => new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate()
export const onDay = (month: string, day: number) => month + '-' + pad(Math.min(day, days(month)))
export const uid = (): string =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')
const euro = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  useGrouping: 'always',
})
// Adding zero turns -0 into 0, which would otherwise print a minus sign.
export const money = (n: number) => euro.format(n / 100 + 0)
export function cents(str: string) {
  const raw = String(str).replace(/[\s€]/g, '')
  const s = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  return /^[+-]?(?:\d+|\d*\.\d{1,2})$/.test(s) ? Math.round(+s * 100) : NaN
}
export function occurrences(item: Move, from: string, to: string, limit = Infinity) {
  const { start, frequency, interval = 1, end, skip = [] } = item
  const result: string[] = []
  if (start > to || item.status === 'cancelled' || (end && end < from) || interval < 1) return result
  const first = local(start),
    now = today()
  const exceptions = new Set(skip)
  for (let i = 0; ; i += interval) {
    let d = start
    if (i > 0) {
      if (frequency === 'monthly' || frequency === 'yearly')
        d = onDay(
          shift(start.slice(0, 7), i * (frequency === 'yearly' ? 12 : 1)),
          item.anchorDay ?? first.getDate(),
        )
      else
        d = dateKey(
          new Date(
            first.getFullYear(),
            first.getMonth(),
            first.getDate() + i * (frequency === 'weekly' ? 7 : 1),
            12,
          ),
        )
    }
    if (d.length !== 10 || d > to || (end && d > end) || (item.paused && d >= (item.pausedFrom || now))) break
    if (d >= from && !exceptions.has(d)) result.push(d)
    if (!frequency || result.length >= limit) break
  }
  return result
}
// Conditions follow the purchase, even when the debit falls after a subsequent change.
export function cardAt(card: Card, date: string): Card {
  const term = card.changes?.findLast((c) => c.start <= date)
  if (!term) return card
  return {
    ...card,
    account: term.account,
    close: term.close,
    pay: term.pay,
    limit: term.limit,
    stamp: term.stamp,
  }
}

export function billing(card: Card, date: string) {
  card = cardAt(card, date)
  let month = date.slice(0, 7)
  if (date > onDay(month, card.close)) month = shift(month, 1)
  const close = onDay(month, card.close)
  return { close, pay: onDay(card.pay > card.close ? month : shift(month, 1), card.pay) }
}
// Preserve existing statement keys and payment overrides. A limit change alone
// never creates a second bill. Different payment terms can share a closing date.
export function statementId(card: Card, date: string, close: string) {
  let previous: Pick<Card, 'account' | 'close' | 'pay'> = card
  let suffix = ''
  for (const term of card.changes ?? []) {
    if (term.start > date) break
    if (term.account !== previous.account || term.pay !== previous.pay || term.close !== previous.close)
      suffix = ':' + term.start
    previous = term
  }
  return card.id + ':' + close + suffix
}
export function cardCycle(card: Card, item: Move, date: string) {
  const when = item.posting?.byBooking ? (bookingDate(item, date) ?? date) : date
  const terms = cardAt(card, date)
  return billing({ ...terms, changes: undefined }, when)
}
export function paymentDate(data: Data, card: Card, date: string, cycle: ReturnType<typeof billing>) {
  const id = statementId(card, date, cycle.close)
  const initial =
    card.openingInCycle &&
    cycle.close === billing(card, card.start).close &&
    id === card.id + ':' + cycle.close
  return data.payments[id]?.date ?? (initial && card.openingDue ? card.openingDue : cycle.pay)
}

// An already closed opening statement has a separate id and includes any duty.
// An open one shares the first purchase cycle, without inventing a purchase.
function openingStatement(data: Data, card: Card, now: string): Bill {
  const close = card.openingInCycle ? billing(card, card.start).close : card.start
  const id = card.openingInCycle
    ? statementId(card, card.start, close)
    : card.id + ':' + card.start + ':opening'
  const date = data.payments[id]?.date ?? card.openingDue!
  return {
    id,
    card,
    close,
    date,
    sum: -card.openingDebt!,
    lines: [],
    ...(card.openingInCycle ? { opening: card.openingDebt } : {}),
    paid: data.payments[id]?.paid ?? date <= now,
  }
}

function expand(data: Data, item: Move, from: string, to: string): Entry[] {
  const original = data.cards.find((c) => c.id === item.account)
  return occurrences(item, from, to).map((date) => {
    const card = original && cardAt(original, date)
    const cycle = card && cardCycle(original!, item, date)
    return {
      item,
      date,
      account: card?.account ?? item.account,
      sum: item.value,
      card,
      pay: cycle && paymentDate(data, original!, date, cycle),
    }
  })
}
export function allMoves(data: Data) {
  return data.invest ? data.moves.concat(cashMoves(data.invest)) : data.moves
}
function addCardLine(
  data: Data,
  statements: Map<string, Bill>,
  original: Card,
  entry: Entry,
  posting: string,
  now: string,
) {
  const { item, date, sum } = entry
  const card = entry.card!
  const { close } = cardCycle(original, item, date),
    id = statementId(original, date, close)
  const bill: Bill = statements.get(id) ?? {
    id,
    card,
    close,
    date: entry.pay!,
    sum: 0,
    lines: [],
    paid: data.payments[id]?.paid ?? entry.pay! <= now,
  }
  if (posting > bill.date) {
    bill.date = posting
    bill.paid = posting <= now && (data.payments[id]?.paid ?? true)
  }
  bill.lines.push(entry)
  bill.sum += sum
  statements.set(id, bill)
}

export function isStatementDuty(item: Move) {
  return (
    item.statementDuty ??
    /^(?:imposta (?:di )?)?bollo(?: (?:su )?(?:estratto conto|carta))?$/i.test(item.name.trim())
  )
}

// The stamp belongs to the statement at close, irrespective of the purchase or debit date.
function statementDuty(original: Card, bill: Bill, now: string): Entry | undefined {
  const stamp = cardAt(original, bill.close).stamp
  if (!stamp || (!bill.lines.length && !bill.opening)) return
  const alreadyCharged = (entry: Entry) => entry.sum < 0 && isStatementDuty(entry.item)
  const confirmed = bill.lines.filter((line) => stateAt(line.item, line.date, now) === 'confirmed')
  // An unconfirmed refund must not remove a duty already incurred on a closed statement.
  const incurred =
    bill.close <= now &&
    !confirmed.some(alreadyCharged) &&
    confirmed.reduce((sum, line) => sum - line.sum, bill.opening ?? 0) > stamp.threshold
  if (!incurred && (-bill.sum <= stamp.threshold || bill.lines.some(alreadyCharged))) return
  const item: Move = {
    id: 'stamp:' + bill.id,
    automaticStamp: true,
    name: 'Imposta di bollo estratto conto',
    category: 'Imposte',
    kind: 'expense',
    account: original.id,
    start: bill.close,
    value: -stamp.amount,
    status: incurred ? 'confirmed' : 'planned',
  }
  return {
    item,
    date: bill.close,
    sum: item.value,
    card: bill.card,
    account: bill.card.account,
    pay: bill.date,
  }
}

// A report may start on the closing day, after most of the purchases in the cycle.
export function cardDuties(data: Data, from: string, to: string): Entry[] {
  const cards = new Map(
    data.cards.filter((c) => c.stamp || c.changes?.some((t) => t.stamp)).map((c) => [c.id, c]),
  )
  if (!cards.size || from > to) return []
  const statements = new Map<string, Bill>()
  const now = today()
  for (const card of cards.values()) {
    if (!card.openingInCycle || !card.openingDebt || card.start > to) continue
    const bill = openingStatement(data, card, now)
    if (bill.close >= from && bill.close <= to) statements.set(bill.id, bill)
  }
  const previous = shift(from.slice(0, 7), -1) + '-01'
  for (const item of data.moves) {
    const card = cards.get(item.account)
    if (!card) continue
    for (const entry of expand(data, item, item.posting?.byBooking ? item.start : previous, to)) {
      const posting = bookingDate(item, entry.date)
      if (posting) addCardLine(data, statements, card, entry, posting, now)
    }
  }
  const duties: Entry[] = []
  for (const bill of statements.values()) {
    if (bill.close < from || bill.close > to) continue
    const duty = statementDuty(cards.get(bill.card.id)!, bill, now)
    if (duty) duties.push(duty)
  }
  return duties
}

export function records(data: Data, from: string, to: string): Entry[] {
  return allMoves(data)
    .filter((m) => !m.to && m.kind !== 'adjustment')
    .flatMap((m) => expand(data, m, from, to))
    .concat(cardDuties(data, from, to))
}

// Each event posts a signed amount to its instrument and the opposite to its counterpart.
export function postings(entry: Entry) {
  const { item, sum } = entry
  return [
    { id: item.account, sum },
    ...(item.splits?.length
      ? item.splits.map((s) => ({ id: s.asset || 'category:' + s.category, sum: -s.value }))
      : [{ id: item.to || 'category:' + item.category, sum: -sum }]),
  ]
}

export function rawForecast(
  data: Data,
  month: string,
  accountId = '',
  actualOnly = false,
  throughMonth = month,
) {
  const accounts = data.accounts.filter((a) => !accountId || a.id === accountId)
  const rows: Row[] = []
  const index = new Map<string, Row>()
  for (let m = month; m.length === 7 && m <= throughMonth; m = shift(m, 1)) {
    const count = days(m)
    for (let i = 1; i <= count; i++) {
      const row = { date: m + '-' + pad(i), events: [], purchases: [], balances: {}, total: 0, cardDebt: 0 }
      rows.push(row)
      index.set(row.date, row)
    }
  }
  const from = rows[0].date,
    to = rows.at(-1)!.date,
    now = today()
  const balances = new Map(
    accounts.map((a) => [a.id, a.start < from && (!actualOnly || a.start <= now) ? a.value : 0]),
  )
  // Apply changes at interval boundaries, including holds carried in from previous months.
  const changes = new Map<string, Array<() => void>>()
  const pending = new Map<string, { outgoing: number; incoming: number }>()
  let transit = 0,
    pendingCost = 0,
    receivable = 0
  function interval(start: string, end: string | undefined, apply: (sign: number) => void) {
    if (start > to || (end && (end <= start || end <= from))) return
    function at(date: string, sign: number) {
      if (date > to) return
      const key = date < from ? from : date
      const list = changes.get(key) ?? []
      list.push(() => apply(sign))
      changes.set(key, list)
    }
    at(start, 1)
    if (end && (!actualOnly || end <= now)) at(end, -1)
  }
  const statements = new Map<string, Bill>()
  const cardsById = new Map(data.cards.map((c) => [c.id, c]))
  let income = 0,
    expense = 0,
    debt = 0
  function book(event: Event) {
    const { date, sum, account } = event
    if (!balances.has(account) || date > to || (actualOnly && date > now)) return
    if (date < from) {
      balances.set(account, balances.get(account)! + sum)
      if (event.bill) debt += sum
      return
    }
    index.get(date)!.events.push(event)
    if (
      (event.entry?.item.to && !accountId) ||
      (event.entry?.item.kind === 'adjustment' && !event.entry.item.investId)
    )
      return
    if (sum > 0) income += sum
    else expense -= sum
  }
  // Opening debt is carried in from outside the ledger. Only the settlement
  // moves cash. No purchase, budget or new spending is inferred.
  const openings = new Map<string, number>()
  for (const card of data.cards) {
    if (
      !card.openingDebt ||
      !card.openingDue ||
      !balances.has(card.account) ||
      card.start > to ||
      (actualOnly && card.start > now)
    )
      continue
    const opening = openingStatement(data, card, now)
    statements.set(opening.id, opening)
    if (card.start < from) debt += card.openingDebt
    else openings.set(card.start, (openings.get(card.start) ?? 0) + card.openingDebt)
  }
  for (const item of allMoves(data)) {
    if (actualOnly && item.status === 'planned') continue
    for (const entry of expand(data, item, item.start, actualOnly && to > now ? now : to)) {
      const { date, sum, card, account } = entry
      if (!card) {
        const due = bookingDate(item, date)
        const arrival = due && (item.posting?.arrival ?? due)
        if (balances.has(item.account)) {
          const day = index.get(date)
          if (day && due !== date) (day.reservations ??= []).push(entry)
          interval(date, due, (sign) => {
            const old = pending.get(item.account) ?? { outgoing: 0, incoming: 0 }
            const outgoing = old.outgoing + sign * Math.max(-sum, 0)
            const incoming = old.incoming + sign * Math.max(sum, 0)
            if (outgoing || incoming) pending.set(item.account, { outgoing, incoming })
            else pending.delete(item.account)
            if (!item.to && sum < 0) pendingCost -= sign * sum
            if (item.investId && sum > 0) receivable += sign * sum
          })
          if (item.to && due && arrival && (!actualOnly || due <= now))
            interval(due, arrival, (sign) => {
              transit -= sign * sum
            })
        }
        for (const leg of postings(entry)) {
          const when = leg.id === item.to ? arrival : due
          if (when && balances.has(leg.id))
            book({ entry, date: when, sum: leg.sum, name: item.name, account: leg.id })
        }
        continue
      }
      if (!balances.has(account)) continue
      const posting = bookingDate(item, date)
      const unsettled = stateAt(item, date, now) === 'pending'
      if (actualOnly && unsettled && sum > 0) continue
      if (date < from) debt -= sum
      else index.get(date)!.purchases.push(entry)
      if ((actualOnly && unsettled) || !posting) continue
      addCardLine(data, statements, cardsById.get(card.id)!, entry, posting, now)
    }
  }
  const bills = [...statements.values()].sort((a, b) => a.close.localeCompare(b.close))
  for (const bill of bills) {
    const duty = statementDuty(cardsById.get(bill.card.id)!, bill, now)
    if (duty && (!actualOnly || duty.date <= now)) {
      bill.lines.push(duty)
      bill.sum += duty.sum
      if (duty.date < from) debt -= duty.sum
      else index.get(duty.date)?.purchases.push(duty)
    }
    bill.lines.sort((a, b) => a.date.localeCompare(b.date))
    if (!actualOnly || bill.paid)
      book({
        name: (bill.lines.length || bill.opening ? 'Addebito ' : 'Debito iniziale · ') + bill.card.name,
        date: bill.date,
        account: bill.card.account,
        sum: bill.sum,
        bill,
      })
  }
  for (const row of rows) {
    for (const apply of changes.get(row.date) ?? []) apply()
    if (pending.size) row.pending = Object.fromEntries(pending)
    if (transit) row.transit = transit
    if (pendingCost) row.pendingCost = pendingCost
    if (receivable) row.receivable = receivable
    debt += openings.get(row.date) ?? 0
    for (const a of accounts)
      if (a.start === row.date && (!actualOnly || a.start <= now)) balances.set(a.id, a.value)
    for (const { account, sum, bill } of row.events) {
      balances.set(account, balances.get(account)! + sum)
      if (bill) debt += sum
    }
    for (const p of row.purchases) debt -= p.sum
    row.balances = Object.fromEntries(balances)
    row.total = [...balances.values()].reduce((s, n) => s + n, 0)
    row.cardDebt = debt
  }
  return { rows, income, expense, bills }
}

export function pendingEntries(data: Data, through: string, asOf = through) {
  return allMoves(data)
    .filter((m) => m.status === 'pending' || m.posting?.date)
    .flatMap((item) =>
      occurrences(item, item.start, through)
        .filter((date) => stateAt(item, date, asOf) === 'pending')
        .map((date) => ({ date, item })),
    )
}
