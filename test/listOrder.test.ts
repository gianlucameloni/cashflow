import { expect, it, vi, afterEach } from 'vitest'
import { blank } from '../src/data'
import { emptyInvest, type Instrument } from '../src/invest'
import { listOrder, openPositions, readPreferences, type Preference } from '../src/listOrder'
import { lockedToday, lockStatus } from '../src/yields'
import type { Data } from '../src/types'
import type { Lock } from '../src/yieldTypes'

const start = '2026-01-01',
  now = '2026-01-10'
const accounts = [
  { id: 'a', name: 'Zeta 12', value: 400000, start, bank: 'Arancio' },
  { id: 'b', name: 'Zeta 2', value: 200000, start, bank: 'Viola' },
  { id: 'c', name: 'Alfa', value: 0, start },
]
const lock: Lock = {
  id: 'l',
  name: 'Vincolo',
  account: 'a',
  value: 350000,
  start,
  end: '2026-05-01',
  rate: 2,
  basis: 365,
  tax: 26,
  interval: 0,
  release: 'none',
  notice: 0,
  paid: 'keep',
  pending: 'keep',
}
const ids = (items: { id: string }[]) => items.map((x) => x.id)
afterEach(() => vi.useRealTimers())

it('ordina i conti sulla sola vista e distingue saldo, libero e dati mancanti', () => {
  vi.useFakeTimers().setSystemTime(new Date(now + 'T12:00Z'))
  const d: Data = { ...blank(), accounts, locks: [lock] }
  const sorted = (by: string) =>
    ids(listOrder(d, { accounts: { by, manual: ['c', 'a'] } }, now)('accounts', accounts))
  expect(sorted('az')).toEqual(['c', 'b', 'a'])
  expect(sorted('bank')).toEqual(['a', 'b', 'c'])
  expect(sorted('balance')).toEqual(['a', 'b', 'c'])
  expect(sorted('free')).toEqual(['b', 'a', 'c'])
  expect(sorted('manual')).toEqual(['c', 'a', 'b'])
  expect(ids(d.accounts)).toEqual(['a', 'b', 'c'])
})

it('ordina le carte per addebito effettivo, circuito, conto e plafond in uso', () => {
  vi.useFakeTimers().setSystemTime(new Date(now + 'T12:00Z'))
  const terms = { start, close: 31, pay: 15, limit: 100000 }
  const cards = [
    {
      ...terms,
      id: 'x',
      name: 'Uno',
      circuit: 'Visa',
      account: 'a',
      openingDebt: 5000,
      openingDue: '2026-01-20',
    },
    {
      ...terms,
      id: 'y',
      name: 'Due',
      circuit: 'Mastercard',
      account: 'b',
      openingDebt: 3000,
      openingDue: '2026-01-15',
    },
    { ...terms, id: 'z', name: 'Tre', account: 'c' },
  ]
  const d: Data = { ...blank(), accounts, cards }
  const sorted = (by: string) => ids(listOrder(d, { cards: { by } }, now)('cards', cards))
  expect(sorted('circuit')).toEqual(['y', 'x', 'z'])
  expect(sorted('due')).toEqual(['y', 'x', 'z'])
  expect(sorted('account')).toEqual(['z', 'y', 'x'])
  expect(sorted('used')).toEqual(['x', 'y', 'z'])
  expect(
    ids(
      listOrder(
        { ...d, cards: cards.map((c) => (c.id === 'z' ? { ...c, limit: 200000 } : c)) },
        { cards: { by: 'limit' } },
        now,
      )('cards', cards),
    )[0],
  ).toBe('z')
})

it('ordina titoli al costo senza liquidità, strumenti e vincoli con tasso aggiornato', () => {
  const instrument: Instrument = {
    id: 'i',
    name: 'Fondo',
    ticker: 'ZZ',
    market: 'XMIL',
    assetClass: 'Azionario',
    isin: 'IE00B4L5Y983',
    region: 'Mondo',
    provider: 'manual',
    symbol: 'ZZ',
  }
  const invest = emptyInvest()
  invest.instruments = [instrument, { ...instrument, id: 'j', ticker: 'AA' }]
  invest.portfolios = [
    { id: 'p', name: 'Primo', account: 'a' },
    { id: 'q', name: 'Secondo', account: 'b' },
  ]
  invest.trades = [
    {
      id: 't',
      portfolio: 'q',
      instrument: 'i',
      kind: 'opening',
      quantity: 1,
      price: 50,
      date: start,
      tax: 0,
      fees: 0,
    },
  ]
  const locks = [
    lock,
    { ...lock, id: 'k', name: 'Altro', rate: 1, changes: [{ ...lock, date: now, rate: 3 }] },
  ]
  const order = listOrder(
    { ...blank(), accounts, locks, invest },
    { portfolios: { by: 'value' }, instruments: { by: 'ticker' }, locks: { by: 'rate' } },
    now,
  )
  expect(ids(order('portfolios', invest.portfolios))).toEqual(['q', 'p'])
  expect(ids(order('instruments', invest.instruments))).toEqual(['j', 'i'])
  expect(ids(order('locks', locks))).toEqual(['k', 'l'])
})

it('recupera le direzioni precedenti e scarta criteri duplicati o non disponibili', () => {
  const prefs = readPreferences(
    JSON.stringify({
      accounts: { by: 'za', manual: ['a', 'b'] },
      cards: { by: 'az' },
      locks: {
        by: 'end',
        then: [{ by: 'end' }, { by: 'market' }, { by: 'rate' }, { by: 'account' }, { by: 'name' }],
      },
      portfolios: { by: 'missing' },
    }),
  )
  expect(prefs.accounts).toMatchObject({ by: 'name', desc: true, manual: ['a', 'b'] })
  expect(prefs.cards).toMatchObject({ by: 'name', desc: false })
  expect(prefs.locks?.then?.map((x) => x.by)).toEqual(['rate', 'account'])
  expect(prefs.portfolios).toBeUndefined()
  expect(readPreferences('{')).toEqual({})
})

it('mantiene in testa gli elementi fissati e usa tre criteri anche con elementi nuovi e parità', () => {
  vi.useFakeTimers().setSystemTime(new Date(now + 'T12:00Z'))
  const list: Data['accounts'] = [
    ...accounts,
    { ...accounts[0], id: 'd', kind: 'deposit' },
    { ...accounts[0], id: 'e', name: 'Zeta 1' },
    { ...accounts[0], id: 'f', kind: 'broker' },
    { ...accounts[0], id: 'g', start: '2027-01-01' },
  ]
  const d = { ...blank(), accounts: list }
  const prefs = {
    accounts: {
      by: 'kind',
      custom: ['deposit', 'current'],
      then: [{ by: 'balance' }, { by: 'name', desc: true }],
      pins: ['c', 'f'],
    },
  }
  const order = listOrder(d, prefs, now)
  expect(ids(order('accounts', list))).toEqual(['c', 'f', 'd', 'a', 'e', 'b', 'g'])
  expect(
    ids(
      order(
        'accounts',
        list.map(({ id }) => ({ id })),
      ),
    ),
  ).toEqual(['c', 'f', 'd', 'a', 'e', 'b', 'g'])
  expect(
    ids(listOrder(d, { accounts: { by: 'balance', desc: false } }, now)('accounts', list)).slice(0, 2),
  ).toEqual(['c', 'b'])
  expect(ids(listOrder(d, { accounts: { by: 'balance', desc: false } }, now)('accounts', list)).at(-1)).toBe(
    'g',
  )
  expect(
    ids(listOrder(d, { accounts: { by: 'manual', manual: ['e', 'd'], pins: ['b'] } }, now)('accounts', list)),
  ).toEqual(['b', 'e', 'd', 'a', 'c', 'f', 'g'])
  expect(ids(list)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
})

it('ordina per capitale vincolato e residuo solo dopo la data effettiva di svincolo', () => {
  vi.useFakeTimers().setSystemTime(new Date(now + 'T12:00Z'))
  const locks: Lock[] = [
    { ...lock, release: 'partial', notice: 2, exits: [{ date: '2026-01-09', value: 200000 }] },
    { ...lock, id: 'k', account: 'b', value: 200000 },
    { ...lock, id: 'old', account: 'c', start: '2025-01-01', end: '2026-01-02', value: 400000 },
  ]
  const d = { ...blank(), accounts, locks }
  const prefs = { accounts: { by: 'locked' }, locks: { by: 'remaining' } }
  expect(ids(listOrder(d, prefs, now)('locks', locks))).toEqual(['l', 'k', 'old'])
  const after = '2026-01-11'
  vi.setSystemTime(new Date(after + 'T12:00Z'))
  const order = listOrder(d, prefs, after)
  expect(ids(order('locks', locks))).toEqual(['k', 'l', 'old'])
  expect(ids(order('accounts', accounts))).toEqual(['b', 'a', 'c'])
})

it('il plafond usa le condizioni di oggi e il prossimo addebito mancante resta in fondo', () => {
  vi.useFakeTimers().setSystemTime(new Date(now + 'T12:00Z'))
  const terms = { start, close: 31, pay: 15, limit: 100000, account: 'a' }
  const cards = [
    {
      ...terms,
      id: 'x',
      name: 'Una',
      openingDebt: 5000,
      openingDue: '2026-01-20',
      changes: [{ ...terms, start: now, limit: 200000 }],
    },
    { ...terms, id: 'y', name: 'Due', openingDebt: 3000, openingDue: '2026-01-15' },
    { ...terms, id: 'z', name: 'Tre' },
  ]
  const d = { ...blank(), accounts, cards }
  expect(ids(listOrder(d, { cards: { by: 'available' } }, now)('cards', cards))).toEqual(['x', 'z', 'y'])
  expect(ids(listOrder(d, { cards: { by: 'due', desc: true } }, now)('cards', cards))).toEqual([
    'x',
    'y',
    'z',
  ])
})

it('ordina le categorie per priorità e lascia i dati mancanti in coda', () => {
  const list = [...accounts, { ...accounts[0], id: 'd', bank: 'Verde' }]
  const order = listOrder(
    { ...blank(), accounts: list },
    { accounts: { by: 'bank', custom: ['viola', 'arancio'] } },
    now,
  )
  expect(ids(order('accounts', list))).toEqual(['b', 'a', 'd', 'c'])
  const desc = listOrder({ ...blank(), accounts: list }, { accounts: { by: 'bank', desc: true } }, now)
  expect(ids(desc('accounts', list))).toEqual(['b', 'd', 'a', 'c'])
})

it('la liquidità broker esclude il conto corrente e i portafogli condivisi seguono il secondo criterio', () => {
  vi.useFakeTimers().setSystemTime(new Date(now + 'T12:00Z'))
  const invest = emptyInvest()
  invest.portfolios = [
    { id: 'p', name: 'Primo', account: 'a' },
    { id: 'q', name: 'Secondo', account: 'b' },
    { id: 'r', name: 'Terzo', account: 'b' },
  ]
  const d: Data = { ...blank(), accounts: [accounts[0], { ...accounts[1], kind: 'broker' }], invest }
  const order = listOrder(d, { portfolios: { by: 'cash', then: [{ by: 'name', desc: true }] } }, now)
  expect(ids(order('portfolios', invest.portfolios))).toEqual(['r', 'q', 'p'])
})

it('ordina le posizioni per portafoglio e risultato, senza quotazione in fondo', () => {
  const security = (id: string, ticker: string): Instrument => ({
    id,
    name: ticker,
    ticker,
    market: 'XMIL',
    assetClass: 'Azionario',
    isin: 'IE00B4L5Y983',
    region: 'Mondo',
    provider: 'manual',
    symbol: ticker,
  })
  const invest = emptyInvest()
  invest.instruments = [security('i', 'ZZ'), security('j', 'AA'), security('k', 'MM')]
  invest.portfolios = [
    { id: 'p', name: 'Zeta', account: 'a' },
    { id: 'q', name: 'Alfa', account: 'b' },
  ]
  const buy = { kind: 'opening' as const, quantity: 2, price: 50, date: start, tax: 0, fees: 0 }
  invest.trades = [
    { ...buy, id: '1', portfolio: 'p', instrument: 'i' },
    { ...buy, id: '2', portfolio: 'q', instrument: 'i' },
    { ...buy, id: '3', portfolio: 'p', instrument: 'j' },
    { ...buy, id: '4', portfolio: 'p', instrument: 'k', quantity: 1 },
  ]
  invest.quotes = [
    { instrument: 'i', date: start, price: 60, source: 'manual' },
    { instrument: 'k', date: start, price: 40, source: 'manual' },
  ]
  const data = { ...blank(), accounts, invest }
  const held = openPositions(data, now)
  const sorted = (pref: Preference) => ids(listOrder(data, { positions: pref }, now)('positions', held))
  expect(sorted({ by: 'gain' })).toEqual(['p:i', 'q:i', 'p:k', 'p:j'])
  expect(sorted({ by: 'gain', desc: false })).toEqual(['p:k', 'p:i', 'q:i', 'p:j'])
  expect(sorted({ by: 'portfolio' })[0]).toBe('q:i')
  expect(sorted({ by: 'name', pins: ['p:k'] })).toEqual(['p:k', 'p:j', 'p:i', 'q:i'])
})

it('stato e capitale residuo distinguono vincoli futuri, scaduti e svincolati', () => {
  const out = { ...lock, release: 'full' as const, exits: [{ date: '2026-01-05', value: lock.value }] }
  const future = { ...lock, start: '2026-02-01' }
  const past = { ...lock, start: '2025-01-01', end: '2026-01-10' }
  expect([lock, out, future, past].map((l) => lockStatus(l, now))).toEqual([
    'Attivo',
    'Svincolato',
    'In programma',
    'Scaduto',
  ])
  expect([lock, out, future, past].map((l) => lockedToday(l, now))).toEqual([350000, 0, undefined, 0])
})
