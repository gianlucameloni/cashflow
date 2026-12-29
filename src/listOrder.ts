import { accountTypes } from './accountOptions'
import { book } from './invest'
import { freeAt } from './liquidity'
import { cardAt, forecast, pendingEntries, rawForecast, shift } from './model'
import type { Data, Bill } from './types'
import { lockAt, lockedToday, lockStatus } from './yields'

export const criteria = {
  accounts: {
    kind: 'Tipologia',
    bank: 'Istituto',
    balance: 'Saldo contabile',
    free: 'Liquidità libera',
    locked: 'Capitale vincolato',
  },
  cards: {
    circuit: 'Circuito',
    account: 'Conto di addebito',
    due: 'Prossimo addebito',
    used: 'Plafond utilizzato',
    available: 'Plafond disponibile',
    limit: 'Plafond totale',
  },
  portfolios: { broker: 'Broker o conto', value: 'Valore dei titoli', cash: 'Liquidità broker' },
  instruments: {
    ticker: 'Ticker',
    market: 'Mercato',
    assetClass: 'Classe di attività',
    region: 'Area geografica',
  },
  locks: {
    account: 'Conto associato',
    value: 'Capitale iniziale',
    remaining: 'Capitale residuo',
    start: 'Decorrenza',
    end: 'Scadenza',
    rate: 'Tasso lordo annuo',
    status: 'Stato',
  },
  positions: {
    portfolio: 'Portafoglio',
    quantity: 'Quote',
    average: 'Prezzo medio di carico',
    price: 'Prezzo',
    value: 'Valore',
    gain: 'Risultato',
  },
}
export type Group = keyof typeof criteria
export type Named = { id: string; name: string; archived?: boolean }
export type Rule = { by: string; desc?: boolean; custom?: string[] }
export type Preference = Rule & { then?: Rule[]; manual?: string[]; pins?: string[]; grouped?: boolean }
export type Preferences = Partial<Record<Group, Preference>>

export const numeric = (by: string) =>
  [
    'balance',
    'free',
    'locked',
    'used',
    'available',
    'limit',
    'value',
    'cash',
    'remaining',
    'rate',
    'quantity',
    'average',
    'price',
    'gain',
  ].includes(by)
export const dated = (by: string) => ['due', 'start', 'end'].includes(by)
export const categorical = (by: string) =>
  ['kind', 'bank', 'circuit', 'account', 'broker', 'market', 'assetClass', 'region', 'portfolio'].includes(by)
export const descending = (rule: Rule) => (typeof rule.desc === 'boolean' ? rule.desc : numeric(rule.by))
export const basic = (by: string) => by === 'archive' || by === 'manual'
export const rulesOf = (p: Preference): Rule[] => [
  { by: p.by, desc: p.desc, custom: p.custom },
  ...(p.then ?? []),
]

function strings(value: unknown) {
  return Array.isArray(value)
    ? [...new Set(value.filter((x): x is string => typeof x === 'string'))]
    : undefined
}

// Older browsers stored the direction in the name criterion itself.
export function readPreferences(json: string): Preferences {
  const prefs: Preferences = {}
  try {
    const saved = JSON.parse(json)
    for (const group of Object.keys(criteria) as Group[]) {
      const p = saved?.[group]
      if (!p) continue
      const rules: Rule[] = []
      for (const r of [p, ...(Array.isArray(p.then) ? p.then : [])]) {
        if (typeof r?.by !== 'string') continue
        const by = ['az', 'za'].includes(r.by) ? 'name' : r.by
        if (basic(by) && !rules.length) {
          rules.push({ by })
          break
        }
        if ((by !== 'name' && !Object.hasOwn(criteria[group], by)) || rules.some((x) => x.by === by)) continue
        rules.push({
          by,
          desc: r.by === 'za' || descending(r),
          custom: categorical(by) ? strings(r.custom) : undefined,
        })
        if (rules.length === 3) break
      }
      const [first, ...then] = rules
      if (first)
        prefs[group] = {
          ...first,
          then,
          manual: strings(p.manual),
          pins: strings(p.pins),
          grouped: group === 'accounts' && first.by === 'kind' && p.grouped === true,
        }
    }
  } catch {}
  return prefs
}

export function cardUsage(id: string, pending: ReturnType<typeof pendingEntries>, bills: Bill[]) {
  const reserved = pending
    .filter((x) => x.item.account === id)
    .reduce((n, x) => n + Math.max(0, -x.item.value), 0)
  const outstanding = bills.filter((b) => b.card.id === id && !b.paid).reduce((s, b) => s - b.sum, reserved)
  return { reserved, outstanding }
}
// A security held in two portfolios is two positions.
export function openPositions(data: Data, now: string) {
  if (!data.invest) return []
  const names = new Map(data.invest.instruments.map((i) => [i.id, i.ticker + ' · ' + i.market]))
  return book(data.invest, now)
    .filter((p) => p.quantity)
    .map((p) => ({
      ...p,
      id: p.portfolio + ':' + p.instrument,
      name: names.get(p.instrument)!,
      gain: p.quoteDate ? p.value - p.cost : undefined,
    }))
}
const compare = new Intl.Collator('it', { sensitivity: 'base', numeric: true }).compare
export type Field = string | number | undefined
// Rows without a value stay last in both directions.
export function compareFields(x: Field, y: Field, desc = false) {
  if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined)
  const diff = typeof x === 'number' && typeof y === 'number' ? x - y : compare(String(x), String(y))
  return desc ? -diff : diff
}
const positions = (ids?: string[]) => new Map(ids?.map((id, i) => [id, i]))

// Account links use IDs so a rename keeps the chosen priority.
export function categories(data: Data, group: Group, by: string, now: string) {
  const items = new Map<string, string>()
  function add(name?: string, id = name?.trim().toLocaleLowerCase('it')) {
    if (name?.trim() && id) items.set(id, name.trim())
    return id
  }
  const values = new Map<string, string | undefined>()
  const accounts = new Map(data.accounts.map((a) => [a.id, a]))
  if (by === 'kind') for (const [id, name] of Object.entries(accountTypes)) add(name, id)
  if (group === 'accounts')
    for (const a of data.accounts) values.set(a.id, by === 'kind' ? (a.kind ?? 'current') : add(a.bank))
  if (group === 'cards')
    for (const c of data.cards) {
      const id = cardAt(c, now).account
      values.set(c.id, by === 'account' ? add(accounts.get(id)?.name, id) : add(c.circuit))
    }
  if (group === 'portfolios')
    for (const p of data.invest?.portfolios ?? []) {
      const a = accounts.get(p.account)
      values.set(p.id, add(a?.bank?.trim() || a?.name))
    }
  if (group === 'instruments')
    for (const i of data.invest?.instruments ?? [])
      values.set(i.id, add(by === 'region' ? i.region : by === 'market' ? i.market : i.assetClass))
  if (group === 'positions') {
    const portfolios = new Map(data.invest?.portfolios.map((p) => [p.id, p.name]))
    for (const p of openPositions(data, now)) values.set(p.id, add(portfolios.get(p.portfolio), p.portfolio))
  }
  if (group === 'locks')
    for (const l of data.locks ?? []) values.set(l.id, add(accounts.get(l.account)?.name, l.account))
  return { items, values }
}
export function categoryOrder(items: Map<string, string>, custom?: string[]) {
  const rank = positions(custom)
  return Array.from(items, ([id, name]) => ({ id, name })).sort(
    (a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size) || compare(a.name, b.name),
  )
}

export function nextDebits(data: Data, now: string) {
  const due = new Map<string, Bill>()
  const cards = new Set(data.cards.map((c) => c.id))
  const through = [...data.cards, ...data.moves.filter((m) => cards.has(m.account))].reduce(
    (end, item) => (item.start.slice(0, 7) > end ? item.start.slice(0, 7) : end),
    shift(now.slice(0, 7), 12),
  )
  for (const b of rawForecast(data, through).bills) {
    const first = due.get(b.card.id)
    if (!b.paid && b.sum < 0 && b.date >= now && (!first || b.date < first.date)) due.set(b.card.id, b)
  }
  return due
}

// Compute a column once, only when one of the active rules needs it.
export function listOrder(data: Data, prefs: Preferences, now: string) {
  let actual: ReturnType<typeof forecast> | undefined
  const current = () => (actual ??= forecast(data, now.slice(0, 7), '', true))
  const accounts = new Map(data.accounts.map((a) => [a.id, a]))
  let held: ReturnType<typeof openPositions> | undefined
  const lists = {
    accounts: data.accounts,
    cards: data.cards,
    portfolios: data.invest?.portfolios ?? [],
    instruments: data.invest?.instruments ?? [],
    locks: data.locks ?? [],
    get positions() {
      return (held ??= openPositions(data, now))
    },
  }
  function column(group: Group, rule: Rule) {
    const { by, custom } = rule
    const values = new Map<string, Field>()
    if (categorical(by)) {
      const labels = categories(data, group, by, now)
      const rank = custom && positions(categoryOrder(labels.items, custom).map((x) => x.id))
      for (const [id, key] of labels.values)
        if (key && labels.items.has(key)) values.set(id, rank ? rank.get(key) : labels.items.get(key))
    } else if (by === 'due') for (const [id, bill] of nextDebits(data, now)) values.set(id, bill.date)
    else if (group === 'accounts') {
      const row = current().rows[+now.slice(-2) - 1]
      for (const a of data.accounts)
        if (a.start <= now)
          values.set(
            a.id,
            by === 'free'
              ? freeAt(row, a.id)
              : by === 'locked'
                ? (row.locked?.[a.id] ?? 0)
                : row.balances[a.id],
          )
    } else if (group === 'cards') {
      const pending = pendingEntries(data, now)
      for (const c of data.cards) {
        const { limit } = cardAt(c, now)
        if (by === 'limit') {
          values.set(c.id, limit)
          continue
        }
        const { outstanding } = cardUsage(c.id, pending, current().bills)
        values.set(c.id, by === 'used' ? outstanding : limit - outstanding)
      }
    } else if (group === 'portfolios' && data.invest) {
      if (by === 'cash') {
        const row = current().rows[+now.slice(-2) - 1]
        for (const p of data.invest.portfolios) {
          const a = accounts.get(p.account)
          if (a?.kind === 'broker' && a.start <= now) values.set(p.id, row.balances[a.id])
        }
      } else {
        const totals = new Map<string, number>()
        for (const p of book(data.invest, now))
          totals.set(p.portfolio, (totals.get(p.portfolio) ?? 0) + p.value)
        for (const p of data.invest.portfolios) values.set(p.id, totals.get(p.id) ?? 0)
      }
    } else if (group === 'instruments')
      for (const i of data.invest?.instruments ?? []) values.set(i.id, i.ticker.trim() || undefined)
    else if (group === 'locks')
      for (const l of data.locks ?? []) {
        if (by === 'remaining') {
          values.set(l.id, lockedToday(l, now))
        } else if (by === 'status') values.set(l.id, lockStatus(l, now))
        else
          values.set(
            l.id,
            by === 'rate' ? lockAt(l, now).rate : by === 'start' ? l.start : by === 'end' ? l.end : l.value,
          )
      }
    else if (group === 'positions')
      for (const p of lists.positions)
        values.set(
          p.id,
          by === 'quantity'
            ? p.quantity
            : by === 'average'
              ? p.cost / p.quantity
              : by === 'price'
                ? p.quoteDate && p.price
                : by === 'gain'
                  ? p.gain
                  : p.value,
        )
    return values
  }
  function comparator(group: Group, pref: Preference) {
    // The quote picker, for example, supplies just the instrument ID.
    const names = new Map(lists[group].map((x) => [x.id, x.name]))
    const pins = positions(pref.pins)
    const manual = positions(pref.manual)
    const rules = basic(pref.by)
      ? []
      : rulesOf(pref).map((rule) => ({
          desc: rule.by === 'za' || descending(rule),
          values: ['name', 'az', 'za'].includes(rule.by) ? names : column(group, rule),
        }))
    return (a: { id: string }, b: { id: string }) => {
      const pinned = (pins.get(a.id) ?? pins.size) - (pins.get(b.id) ?? pins.size)
      if (pinned) return pinned
      if (pref.by === 'archive') return 0
      if (pref.by === 'manual') return (manual.get(a.id) ?? manual.size) - (manual.get(b.id) ?? manual.size)
      for (const { desc, values } of rules) {
        const diff = compareFields(values.get(a.id), values.get(b.id), desc)
        if (diff) return diff
      }
      return compare(names.get(a.id) ?? '', names.get(b.id) ?? '')
    }
  }
  // Editors and default selections still use the original arrays.
  const cache = new Map<Group, ReturnType<typeof comparator>>()
  return <T extends { id: string }>(group: Group, items: T[]) => {
    const pref = prefs[group]
    if (!pref || (pref.by === 'archive' && !pref.pins?.length)) return items
    const sort = cache.get(group) ?? comparator(group, pref)
    cache.set(group, sort)
    return [...items].sort(sort)
  }
}
