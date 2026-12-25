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
const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })
export const money = (n: number) => euro.format(n / 100)
export function cents(str: string) {
  const raw = String(str).replace(/[\s€]/g, '')
  const s = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  return /^[+-]?(?:\d+|\d*\.\d{1,2})$/.test(s) ? Math.round(+s * 100) : NaN
}
export function occurrences(item: Move, from: string, to: string) {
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
    if (!frequency) break
  }
  return result
}
export function billing(card: Card, date: string) {
  let month = date.slice(0, 7)
  if (date > onDay(month, card.close)) month = shift(month, 1)
  const close = onDay(month, card.close)
  return { close, pay: onDay(card.pay > card.close ? month : shift(month, 1), card.pay) }
}
function expand(data: Data, item: Move, from: string, to: string): Entry[] {
  const card = data.cards.find((c) => c.id === item.account)
  return occurrences(item, from, to).map((date) => {
    const cycle = card && billing(card, date)
    return {
      item,
      date,
      account: card?.account ?? item.account,
      sum: item.value,
      card,
      pay: cycle && (data.payments[card!.id + ':' + cycle.close]?.date ?? cycle.pay),
    }
  })
}
export function records(data: Data, from: string, to: string): Entry[] {
  return data.moves.filter((m) => !m.to && m.kind !== 'adjustment').flatMap((m) => expand(data, m, from, to))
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
  const statements = new Map<string, Bill>()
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
    if ((event.entry?.item.to && !accountId) || event.entry?.item.kind === 'adjustment') return
    if (sum > 0) income += sum
    else expense -= sum
  }
  for (const item of data.moves) {
    if (actualOnly && item.status === 'planned') continue
    for (const entry of expand(data, item, item.start, actualOnly && to > now ? now : to)) {
      const { date, sum, card, account, pay } = entry
      if (!card) {
        for (const leg of postings(entry))
          if (balances.has(leg.id)) book({ entry, date, sum: leg.sum, name: item.name, account: leg.id })
        continue
      }
      if (!balances.has(account)) continue
      const { close } = billing(card, date),
        id = card.id + ':' + close
      const bill: Bill = statements.get(id) ?? {
        id,
        card,
        close,
        date: pay!,
        sum: 0,
        lines: [],
        paid: data.payments[id]?.paid ?? pay! <= now,
      }
      bill.lines.push(entry)
      bill.sum += sum
      statements.set(id, bill)
      if (date < from) debt -= sum
      else index.get(date)!.purchases.push(entry)
    }
  }
  const bills = [...statements.values()].sort((a, b) => a.close.localeCompare(b.close))
  for (const bill of bills) {
    bill.lines.sort((a, b) => a.date.localeCompare(b.date))
    if (!actualOnly || bill.paid)
      book({
        name: 'Addebito ' + bill.card.name,
        date: bill.date,
        account: bill.card.account,
        sum: bill.sum,
        bill,
      })
  }
  for (const row of rows) {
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
