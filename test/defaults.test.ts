import { expect, test } from 'vitest'
import { changesClosedHistory, closing } from '../src/closing'
import { blank } from '../src/data'
import { assignDefaults, defaultDestination, defaultKeys, defaultSource } from '../src/defaults'
import { demo } from '../src/demo'
import { forecast } from '../src/model'
import { schema, validate } from '../src/schema'

const date = '2026-08-15'
const start = '2026-01-01'
function sample() {
  const d = blank()
  d.accounts = ['a', 'b', 'c'].map((id) => ({ id, name: 'Conto ' + id, start, value: 0 }))
  d.cards = [{ id: 'k', name: 'Carta', account: 'b', start, close: 31, pay: 15, limit: 100000 }]
  return d
}
const book = (d: ReturnType<typeof sample>, sources: object, preferred?: string) => {
  d.booking = { ...assignDefaults(d, '', []), sources, preferred }
  return d
}

test('senza scelte resta il primo conto attivo', () => {
  const d = sample()
  expect(defaultSource(d, { use: 'expense', date })).toBe('a')
  d.accounts[0].archived = true
  d.accounts[1].start = '2026-09-01'
  expect(defaultSource(d, { use: 'expense', date })).toBe('c')
  expect(defaultSource(blank(), { date })).toBe('')
  expect(defaultDestination(d, 'c', date)).toBeUndefined()
})

test('ogni uso ha la propria scelta, poi vale quella generale', () => {
  const d = book(sample(), { expense: 'k', income: 'c' }, 'b')
  expect(defaultSource(d, { use: 'expense', date })).toBe('k')
  expect(defaultSource(d, { use: 'income', date, banks: d.accounts })).toBe('c')
  expect(defaultSource(d, { use: 'from', date, banks: d.accounts })).toBe('b')
  expect(defaultSource(d, { date })).toBe('b')
})

test('una carta indica il conto di addebito dove serve un conto', () => {
  const d = book(sample(), {}, 'k')
  expect(defaultSource(d, { date })).toBe('k')
  expect(defaultSource(d, { use: 'income', date, banks: d.accounts })).toBe('b')
  expect(defaultSource(d, { date, banks: d.accounts.filter((a) => a.id !== 'b') })).toBe('a')
})

test('le scelte archiviate, future o rimosse vengono saltate', () => {
  const d = book(sample(), { expense: 'k', income: 'sparito', to: 'c' }, 'c')
  d.cards[0].archived = true
  expect(defaultSource(d, { use: 'expense', date })).toBe('c')
  expect(defaultSource(d, { use: 'income', date })).toBe('c')
  expect(defaultDestination(d, 'a', date)).toBe('c')
  expect(defaultDestination(d, 'c', date)).toBeUndefined()
  d.accounts[2].start = '2026-09-01'
  expect(defaultSource(d, { use: 'expense', date })).toBe('a')
  expect(defaultDestination(d, 'a', date)).toBeUndefined()
})

test('assegnare un conto non tocca gli altri usi né le regole esistenti', () => {
  const d = book(sample(), { expense: 'k', income: 'a' }, 'a')
  d.booking!.suggest = true
  const next = assignDefaults(d, 'c', ['income', 'to'])
  expect(next).toMatchObject({ suggest: true, preferred: 'a', sources: { expense: 'k', income: 'c', to: 'c' } })
  d.booking = next
  expect(defaultKeys(d, 'c')).toEqual(['income', 'to'])
  d.booking = assignDefaults(d, 'c', [])
  expect(defaultKeys(d, 'c')).toEqual([])
  expect(defaultKeys(d, 'k')).toEqual(['expense'])
})

test('i predefiniti sono validi nell’archivio e non cambiano calcoli o mesi chiusi', () => {
  const d = demo('2026-03')
  d.closings = [closing(d, '2026-01')]
  const next = { ...d, booking: assignDefaults(d, d.accounts[1].id, ['expense', 'preferred']) }
  const parsed = schema.parse(JSON.parse(JSON.stringify(next)))
  validate(parsed)
  expect(parsed.booking!.sources).toEqual({ expense: d.accounts[1].id })
  expect(changesClosedHistory(d, next)).toBe(false)
  expect(forecast(next, '2026-04')).toEqual(forecast(d, '2026-04'))
})
