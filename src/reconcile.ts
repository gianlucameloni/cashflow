import { bookingDate, stateAt } from './posting'
import { addCategories, replaceOrAppend, replaceOccurrence, suggest } from './financeOps'
import { allMoves, occurrences, rawForecast, today } from './ledger'
import { offsetDays } from './analytics'
import type { Bill, Data, Move } from './types'

export type Candidate = { key: string; label: string; date: string; amount: number } & (
  { type: 'post' | 'pair'; move: Move } | { type: 'bill'; bill: Bill }
)

export type Selection = { item: Move; target?: Candidate }

const normalized = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const transferText = (name: string) => /giroconto|trasferimento|bonifico|transfer/i.test(name)

// Match rows by cents and calendar day, then require explicit confirmation
// to modify an existing entry. A generated investment leg cannot be edited.
export function bankReview(data: Data, account: string, rows: Move[]) {
  const isBank = data.accounts.some((a) => a.id === account)
  const dates = rows
    .map((r) => r.start)
    .filter(Boolean)
    .sort()
  const from = dates.length ? offsetDays(dates[0], -3) : today()
  const until = dates.length ? offsetDays(dates.at(-1)!, 3) : today()
  const history = new Map<string, Move[]>()
  const byDay = new Map<string, { m: Move; value: number; occurrence: string }[]>()
  const outstanding = new Map<string, { m: Move; occurrence: string; value: number }[]>()
  const other = new Map<string, Move[]>()
  const combined = new Map<string, { id: string; date: string; value: number }>()
  const sources = new Map(data.accounts.map((a) => [a.id, a]))
  const closed = data.closings?.at(-1)?.month ?? ''
  for (const m of dates.length ? allMoves(data) : []) {
    if (m.status === 'cancelled') continue
    if (
      stateAt(m, m.start, today()) === 'confirmed' &&
      !m.to &&
      !m.splits &&
      !m.investId &&
      m.kind !== 'adjustment' &&
      m.category &&
      m.start <= today()
    ) {
      const k = normalized(m.name)
      if (k.length >= 3) {
        const examples = history.get(k) ?? []
        examples.push(m)
        history.set(k, examples)
      }
    }
    if (m.account !== account && m.to !== account) {
      if (
        isBank &&
        sources.has(m.account) &&
        !m.frequency &&
        !m.to &&
        !m.splits &&
        !m.investId &&
        !m.yieldKey &&
        m.status !== 'pending' &&
        (!m.posting?.date || m.posting.date === m.start) &&
        stateAt(m, m.start, today()) === 'confirmed' &&
        (m.kind === undefined || m.kind === 'expense' || m.kind === 'income') &&
        !m.valueDate
      ) {
        const key = m.start + ':' + m.value
        const list = other.get(key) ?? []
        list.push(m)
        other.set(key, list)
      }
      continue
    }
    const first = m.status === 'pending' || m.posting ? m.start : from
    for (const date of occurrences(m, first, until)) {
      const booked =
        m.to === account && m.posting?.arrival ? m.posting.arrival : (bookingDate(m, date) ?? date)
      if (m.status === 'pending' && m.account === account && !m.to) {
        const key = normalized(m.name) + ':' + m.value
        const list = outstanding.get(key) ?? []
        list.push({ m, occurrence: date, value: m.value })
        outstanding.set(key, list)
      }
      for (const key of new Set([date, booked])) {
        if (key < from || key > until) continue
        const list = byDay.get(key) ?? []
        list.push({ m, occurrence: date, value: m.account === account ? m.value : -m.value })
        byDay.set(key, list)
      }
      if (m.investId && !m.frequency) {
        const item = combined.get(m.investId) ?? { id: m.investId, date: booked, value: 0 }
        item.value += m.value
        combined.set(m.investId, item)
      }
    }
  }
  const totals = new Set([...combined.values()].map((t) => t.date + ':' + t.value))
  const bills =
    dates.length && data.cards.length
      ? rawForecast(data, until.slice(0, 7), isBank ? account : '', true).bills.filter(
          (b) => (isBank || b.card.id === account) && b.sum && b.date >= from && b.date <= until,
        )
      : []
  const seen = new Set<string>()
  return rows.map((item) => {
    const name = normalized(item.name)
    const { value, start } = item
    const signature = JSON.stringify([start, name, value])
    const inFile = seen.has(signature)
    if (start && value) seen.add(signature)
    const rule = suggest(data, item.name)
    const previous = (history.get(name) ?? []).filter(
      (m) => m.start <= start && Math.sign(m.value) === Math.sign(value),
    )
    const category =
      rule?.category || (new Set(previous.map((m) => m.category)).size === 1 ? previous[0].category : '')
    const merchant =
      rule?.merchant ||
      (new Set(previous.map((m) => m.merchant)).size === 1 ? previous[0].merchant : undefined)
    const targets: Candidate[] = []
    let reason = ''
    let transfer = isBank && transferText(item.name)
    if (start && value) {
      for (const delta of [0, -1, 1, -2, 2, -3, 3]) {
        const day = offsetDays(start, delta)
        const nearby = byDay.get(day) ?? []
        const matches = delta
          ? nearby
          : [
              ...nearby,
              ...(outstanding.get(name + ':' + value) ?? []).filter(
                (x) => x.occurrence <= start && x.occurrence >= offsetDays(start, -90),
              ),
            ]
        for (const { m, occurrence, value: expected } of matches) {
          const equal = expected === value
          const sameName =
            name.length >= 3 &&
            (name === normalized(m.name) || (!!m.merchant && name === normalized(m.merchant)))
          const pending = m.status === 'planned' || m.status === 'pending' || m.estimated
          if (!equal && !(pending && sameName && Math.sign(expected) === Math.sign(value) && !m.splits))
            continue
          if (delta && !pending && !sameName && !m.to && !m.investId) continue
          if (m.investId) {
            reason = m.frequency ? 'Possibile PAC · verifica gli eseguiti' : 'Operazione titoli già presente'
            continue
          }
          if (m.to) transfer = true
          if (
            pending &&
            !m.yieldKey &&
            start <= today() &&
            (m.status !== 'pending' ||
              (start >= occurrence &&
                m.account === account &&
                (!m.posting?.arrival || start <= m.posting.arrival))) &&
            occurrence.slice(0, 7) > closed &&
            start.slice(0, 7) > closed
          ) {
            if (targets.some((t) => t.key === 'post:' + m.id + ':' + occurrence)) continue
            targets.push({
              key: 'post:' + m.id + ':' + occurrence,
              type: 'post',
              move: m,
              date: occurrence,
              amount: expected,
              label: (m.status === 'pending' ? 'Abbina e contabilizza ' : 'Conferma ') + m.name,
            })
          } else if (!reason)
            reason = m.to
              ? 'Giroconto già presente'
              : sameName && !delta
                ? 'Possibile duplicato'
                : 'Stesso importo · ' + m.name
        }
        if (totals.has(day + ':' + value)) reason = 'Totale eseguito con spese già presente'
      }
      for (const bill of bills) {
        if (
          bill.sum !== (isBank ? value : -value) ||
          Math.abs(Date.parse(bill.date) - Date.parse(start)) > 3 * 86400000
        )
          continue
        reason = 'Saldo carta · ' + bill.card.name
        if (
          isBank &&
          start <= today() &&
          start >= bill.close &&
          (!data.payments[bill.id]?.paid || start !== bill.date) &&
          start.slice(0, 7) > closed &&
          bill.date.slice(0, 7) > closed
        )
          targets.push({
            key: 'bill:' + bill.id,
            type: 'bill',
            bill,
            date: bill.date,
            label: 'Registra pagamento ' + bill.card.name,
            amount: value,
          })
      }
      for (const m of other.get(start + ':' + -value) ?? []) {
        if (!(transfer || transferText(m.name)) || start.slice(0, 7) <= closed) continue
        transfer = true
        targets.push({
          key: 'pair:' + m.id + ':' + start,
          type: 'pair',
          move: m,
          date: start,
          amount: -m.value,
          label: 'Converti in giroconto · ' + sources.get(m.account)?.name + ' · ' + m.name,
        })
      }
    }
    const blocked =
      !!start && (start.slice(0, 7) <= closed || (!!item.valueDate && item.valueDate.slice(0, 7) <= closed))
    return {
      item: {
        ...item,
        category: item.category || category || 'Altro',
        merchant: item.merchant || merchant || undefined,
      },
      transfer,
      targets,
      learned: !rule && !item.category && !!category,
      blocked,
      reason: inFile
        ? 'Possibile duplicato'
        : reason || (targets.length ? 'Possibile abbinamento' : transfer ? 'Possibile giroconto' : ''),
    }
  })
}

export function commitReview(data: Data, selections: Selection[]): Data {
  const used = new Set<string>()
  let moves = data.moves
  const payments = { ...data.payments }
  const added: Move[] = []
  for (const { item, target } of selections) {
    if (!target) {
      added.push(item)
      continue
    }
    if (used.has(target.key)) throw Error('Lo stesso abbinamento è selezionato su più righe.')
    used.add(target.key)
    if (target.type === 'bill') {
      payments[target.bill.id] = { date: item.start, paid: true }
    } else {
      const original = target.move
      const next: Move =
        target.type === 'pair'
          ? {
              ...original,
              batch: undefined,
              account: item.value < 0 ? item.account : original.account,
              to: item.value < 0 ? original.account : item.account,
              value: -Math.abs(item.value),
              kind: 'transfer',
              nextBudgetMonth: undefined,
              category: '',
              status: 'confirmed',
              merchant: undefined,
            }
          : {
              ...original,
              start: original.status === 'pending' ? target.date : item.start,
              posting: {
                byBooking: original.posting?.byBooking,
                arrival: original.posting?.arrival,
                origin: 'bank',
                date: item.start,
              },
              status: 'confirmed',
              estimated: false,
              value: original.to ? -Math.abs(item.value) : item.value,
              merchant: original.merchant || item.merchant,
              valueDate: item.valueDate ?? original.valueDate,
            }
      moves = replaceOccurrence(moves, original, target.date, 'one', next)
    }
  }
  return addCategories(
    { ...data, moves: [...moves, ...added], payments },
    added.map((m) => m.category),
  )
}

export function bankReference(data: Data, account: string, date: string, value: number): Data {
  const reconciliations = replaceOrAppend(
    data.reconciliations ?? [],
    { account, date, value },
    (r) => r.account === account && r.date === date,
  )
  return { ...data, reconciliations }
}

// Store header names only. A changed statement layout must not reuse stale assignments.
export function readMapping<T extends Record<string, string>>(
  key: string,
  headers: string[],
  automatic: T,
): T {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      saved &&
      typeof saved === 'object' &&
      Object.keys(automatic).every((k) => {
        const h = (saved as Record<string, unknown>)[k]
        return typeof h === 'string' && (!h || headers.includes(h))
      })
    )
      return Object.fromEntries(Object.keys(automatic).map((k) => [k, (saved as T)[k] || automatic[k]])) as T
  } catch {}
  return automatic
}
export function keepMapping(key: string, mapping: Record<string, string>) {
  try {
    localStorage.setItem(key, JSON.stringify(mapping))
  } catch {}
}
