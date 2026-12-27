import { expect, it, vi, afterEach } from 'vitest'
import { blank } from '../src/data'
import { emptyInvest, type Instrument } from '../src/invest'
import { listOrder } from '../src/listOrder'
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
