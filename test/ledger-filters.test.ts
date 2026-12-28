import { expect, test } from 'vitest'
import { listedTotals, income, spend, splitEntries, sum } from '../src/analytics'
import { changes } from '../src/changes'
import { changesClosedHistory, closing } from '../src/closing'
import { blank } from '../src/data'
import { demo } from '../src/demo'
import { renameCategory } from '../src/financeOps'
import { entries, onDay, occurrences } from '../src/model'
import { schema } from '../src/schema'
import type { Move } from '../src/types'

const move = (p: Partial<Move>): Move => ({
  id: 'm',
  name: 'Voce',
  start: '2026-03-01',
  account: 'a',
  value: -1000,
  category: 'Casa',
  ...p,
})
const total = (moves: Move[], category?: string) =>
  listedTotals(
    moves.map((item) => ({ item, date: item.start })),
    category,
  )

test('i totali dei risultati classificano le voci come i report', () => {
  const list = [
    move({ value: -10000 }),
    move({ kind: 'refund', value: 2500 }),
    move({ kind: 'income', value: 50000, category: 'Stipendio' }),
    move({ status: 'pending', value: -300 }),
    move({ kind: 'transfer', to: 'b', value: -9900 }),
    move({ kind: 'adjustment', value: -8800 }),
    move({ status: 'planned', value: -7700 }),
    move({ status: 'cancelled', value: -6600 }),
  ]
  expect(total(list)).toEqual({ income: 50000, spending: 7800 })
  expect(total(list, 'Casa')).toEqual({ income: 0, spending: 7800 })
})

test('di una spesa divisa conta solo la quota della categoria cercata', () => {
  const split = move({
    value: -10000,
    splits: [
      { category: 'Casa / Bollette', value: -6000 },
      { category: 'Svago', value: -3000 },
      { category: 'Casa', value: -1000, asset: 'mutuo' },
    ],
  })
  expect(total([split])).toEqual({ income: 0, spending: 9000 })
  expect(total([split], 'Casa')).toEqual({ income: 0, spending: 6000 })
  expect(total([split], 'Svago')).toEqual({ income: 0, spending: 3000 })
})

test('un mese intero coincide con le voci di storico', () => {
  const data = demo('2026-03')
  const [from, to] = ['2026-02-01', onDay('2026-02', 31)]
  const lines = splitEntries(entries(data, from, to).filter((e) => e.item.status !== 'planned'))
  const rows = data.moves.flatMap((item) => occurrences(item, from, to).map((date) => ({ item, date })))
  const { income: earned, spending } = listedTotals(rows)
  expect(spending).toBeGreaterThan(0)
  expect({ earned, spending }).toEqual({ earned: sum(lines, income), spending: sum(lines, spend) })
})

test('i filtri salvati sono facoltativi, seguono la categoria e non toccano i mesi chiusi', () => {
  expect(schema.parse(blank())).not.toHaveProperty('ledgerFilters')
  const data = demo('2026-03')
  data.closings = [closing(data, '2026-01')]
  const next = { ...data, ledgerFilters: [{ name: 'Spesa', filters: { category: 'Casa / Bollette' } }] }
  expect(schema.parse(next).ledgerFilters).toEqual(next.ledgerFilters)
  expect(changesClosedHistory(data, next)).toBe(false)
  expect(changes(data, next)).toEqual(['Filtri dei movimenti'])
  const renamed = renameCategory(next, 'Casa', { name: 'Abitazione', color: '#000000', icon: 'x' })
  expect(renamed.ledgerFilters![0].filters.category).toBe('Abitazione / Bollette')
  expect(renameCategory(data, 'Casa', { name: 'Abitazione', color: '#000000', icon: 'x' })).not.toHaveProperty(
    'ledgerFilters',
  )
})
