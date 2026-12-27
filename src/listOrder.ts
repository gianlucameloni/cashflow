import { accountTypes } from './accountOptions'
import { book } from './invest'
import { freeAt } from './liquidity'
import { cardAt, forecast, pendingEntries, rawForecast, shift } from './model'
import type { Data, Bill } from './types'
import { lockAt } from './yields'

export const criteria = {
  accounts: { kind: 'Tipologia', bank: 'Istituto', balance: 'Saldo contabile', free: 'Liquidità libera' },
  cards: {
    circuit: 'Circuito',
    account: 'Conto di addebito',
    due: 'Prossimo addebito',
    used: 'Plafond utilizzato',
  },
  portfolios: { broker: 'Broker o conto', value: 'Valore dei titoli' },
  instruments: { ticker: 'Ticker', market: 'Mercato', assetClass: 'Classe di attività' },
  locks: { value: 'Capitale iniziale', end: 'Scadenza', rate: 'Tasso lordo annuo' },
}
export type Group = keyof typeof criteria
export type Preference = { by: string; manual?: string[] }
export type Preferences = Partial<Record<Group, Preference>>
export type Named = { id: string; name: string }

export function cardUsage(id: string, pending: ReturnType<typeof pendingEntries>, bills: Bill[]) {
  const reserved = pending
    .filter((x) => x.item.account === id)
    .reduce((n, x) => n + Math.max(0, -x.item.value), 0)
  const outstanding = bills.filter((b) => b.card.id === id && !b.paid).reduce((s, b) => s - b.sum, reserved)
  return { reserved, outstanding }
}

const compare = new Intl.Collator('it', { sensitivity: 'base', numeric: true }).compare
type Field = string | number | undefined

// Build ranks separately from the ledger. Editors and defaults still use the original arrays.
function ranks<T extends Named>(items: T[], pref: Preference | undefined, field: (item: T) => Field) {
  const by = pref?.by
  if (!by || by === 'archive') return
  if (by === 'manual') return new Map(pref.manual?.map((id, i) => [id, i]))
  const sorted = items.map((item) => ({ item, key: by === 'az' || by === 'za' ? undefined : field(item) }))
  sorted.sort((a, b) => {
    const name = compare(a.item.name, b.item.name)
    if (by === 'az' || by === 'za') return by === 'az' ? name : -name
    if (a.key === undefined || b.key === undefined)
      return Number(a.key === undefined) - Number(b.key === undefined) || name
    return (
      (typeof a.key === 'number' && typeof b.key === 'number'
        ? b.key - a.key
        : compare(String(a.key), String(b.key))) || name
    )
  })
  return new Map(sorted.map(({ item }, i) => [item.id, i]))
}

export function listOrder(data: Data, prefs: Preferences, now: string) {
  const month = now.slice(0, 7)
  const accountBy = prefs.accounts?.by
  const cardBy = prefs.cards?.by
  const actual =
    accountBy === 'balance' || accountBy === 'free' || cardBy === 'used'
      ? forecast(data, month, '', true)
      : undefined
  const row = actual?.rows[+now.slice(-2) - 1]
  const pending = cardBy === 'used' ? pendingEntries(data, now) : []
  const due = new Map<string, string>()
  if (cardBy === 'due') {
    // Include future one-off purchases and card activations beyond the annual forecast.
    const cards = new Set(data.cards.map((c) => c.id))
    const through = [...data.cards, ...data.moves.filter((m) => cards.has(m.account))].reduce(
      (end, item) => (item.start.slice(0, 7) > end ? item.start.slice(0, 7) : end),
      shift(month, 12),
    )
    for (const b of rawForecast(data, through).bills) {
      const first = due.get(b.card.id)
      if (!b.paid && b.sum < 0 && b.date >= now && (!first || b.date < first)) due.set(b.card.id, b.date)
    }
  }
  const values = new Map<string, number>()
  if (prefs.portfolios?.by === 'value' && data.invest)
    for (const p of book(data.invest, now)) values.set(p.portfolio, (values.get(p.portfolio) ?? 0) + p.value)
  const accounts = new Map(data.accounts.map((a) => [a.id, a]))
  const order = {
    accounts: ranks(data.accounts, prefs.accounts, (a) => {
      if (accountBy === 'kind') return accountTypes[a.kind ?? 'current']
      if (accountBy === 'bank') return a.bank?.trim() || undefined
      if (row && a.start <= now) return accountBy === 'free' ? freeAt(row, a.id) : row.balances[a.id]
    }),
    cards: ranks(data.cards, prefs.cards, (c) => {
      if (cardBy === 'used' && actual) return cardUsage(c.id, pending, actual.bills).outstanding
      if (cardBy === 'due') return due.get(c.id)
      if (cardBy === 'account') return accounts.get(cardAt(c, now).account)?.name
      return c.circuit?.trim() || undefined
    }),
    portfolios: ranks(data.invest?.portfolios ?? [], prefs.portfolios, (p) => {
      if (prefs.portfolios?.by === 'value') return values.get(p.id) ?? 0
      const a = accounts.get(p.account)
      return a?.bank?.trim() || a?.name
    }),
    instruments: ranks(data.invest?.instruments ?? [], prefs.instruments, (i) =>
      prefs.instruments?.by === 'ticker'
        ? i.ticker
        : prefs.instruments?.by === 'market'
          ? i.market
          : i.assetClass,
    ),
    locks: ranks(data.locks ?? [], prefs.locks, (l) =>
      prefs.locks?.by === 'rate' ? lockAt(l, now).rate : prefs.locks?.by === 'value' ? l.value : l.end,
    ),
  }
  return <T extends { id: string }>(group: Group, items: T[]) => {
    const rank = order[group]
    if (!rank) return items
    const position = (x: T) => rank.get(x.id) ?? Number.MAX_SAFE_INTEGER
    return [...items].sort((a, b) => position(a) - position(b))
  }
}
