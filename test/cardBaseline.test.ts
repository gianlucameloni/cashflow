import { describe, it, expect } from 'vitest'
import { blank } from '../src/data'
import { billing, entries, forecast, records } from '../src/model'
import { schema, validate } from '../src/schema'
import { firstDebit, effectiveOccurrence, replaceOccurrence, updateCardTerms } from '../src/financeOps'
import { closing, changesClosedHistory } from '../src/closing'
import type { Move } from '../src/types'

const start = '2024-01-01'
const card = { id: 'visa', start, name: 'Visa', account: 'bank', limit: 200000, close: 31, pay: 15 }
const terms = { account: 'other', limit: 250000, close: 31, pay: 21, start: '2024-01-15' }
const move: Move = {
  id: 'rent',
  start: '2024-01-31',
  name: 'Affitto',
  category: 'Casa',
  account: 'visa',
  value: -25000,
  frequency: 'monthly',
  kind: 'expense',
}
function fixture() {
  const data = schema.parse({
    ...blank(),
    accounts: [
      { id: 'bank', start, name: 'Banca', value: 100000 },
      { id: 'other', start, name: 'Secondo', value: 0 },
    ],
    cards: [{ ...card, start: '2024-01-10', openingDebt: 15000, openingDue: '2024-02-15' }],
  })
  validate(data)
  return data
}
describe('Debito iniziale', () => {
  it('riduce il patrimonio una sola volta e non entra tra gli acquisti', () => {
    const data = fixture()
    expect(forecast(data, '2024-01').rows[8].cardDebt).toBe(0)
    expect(closing(data, '2024-01')).toMatchObject({ spending: 0, net: 85000, cardDebt: 15000 })
    const { rows, bills } = forecast(data, '2024-02')
    expect(rows[13]).toMatchObject({ total: 100000, cardDebt: 15000 })
    expect(rows[14]).toMatchObject({ total: 85000, cardDebt: 0 })
    expect(bills[0]).toMatchObject({ sum: -15000, lines: [] })
    expect(closing(data, '2024-03')).toMatchObject({ spending: 0, net: 85000, cardDebt: 0 })
    expect(entries(data, start, '2024-03-31')).toHaveLength(0)
  })
  it('rispetta una scadenza personalizzata anche cambiando conto per i nuovi acquisti', () => {
    const data = fixture()
    data.payments['visa:2024-01-10:opening'] = { date: '2024-03-05', paid: true }
    data.cards = [updateCardTerms(data.cards[0], terms)]
    validate(data)
    expect(closing(data, '2024-02').cardDebt).toBe(15000)
    expect(forecast(data, '2024-03').rows[4].balances).toEqual({ bank: 85000, other: 0 })
  })
  it('rifiuta scadenze mancanti o impossibili e modifiche fuori ordine', () => {
    const data = fixture()
    for (const change of [
      { openingDue: undefined },
      { openingDue: start },
      { changes: [terms, terms] },
      { changes: [{ ...terms, account: 'missing' }] },
    ]) {
      expect(() => validate({ ...data, cards: [{ ...data.cards[0], ...change }] })).toThrow()
    }
  })
})
describe('Decorrenza', () => {
  it('separa gli addebiti per conto anche a parità di chiusura e conserva le personalizzazioni', () => {
    const data = fixture()
    data.cards = [updateCardTerms(card, terms)]
    data.moves = [
      { ...move, id: 'first', start, frequency: undefined },
      { ...move, frequency: undefined },
    ]
    data.payments['visa:2024-01-31'] = { date: '2024-02-16', paid: true }
    validate(data)
    expect(billing(data.cards[0], terms.start)).toEqual({ close: '2024-01-31', pay: '2024-02-21' })
    const result = forecast(data, '2024-02')
    expect(result.bills.map((b) => b.date)).toEqual(['2024-02-16', '2024-02-21'])
    expect(result.rows[20].balances).toEqual({ bank: 75000, other: -25000 })
    data.cards = [updateCardTerms(card, { ...terms, account: 'bank', pay: 15 })]
    expect(forecast(data, '2024-02').bills).toHaveLength(1)
  })
  it('preserva il mese chiuso, il giorno 31 e le eccezioni', () => {
    const data = fixture()
    const series = { ...move, skip: ['2024-03-31'] }
    data.moves = [series]
    data.closings = [closing(data, '2024-01')]
    const pivot = effectiveOccurrence(series, '2024-02-01')!
    expect(pivot).toBe('2024-02-29')
    expect(effectiveOccurrence(series, '2024-03-01')).toBe('2024-04-30')
    const moves = replaceOccurrence([series], series, pivot, 'future', {
      ...series,
      start: pivot,
      value: -40000,
    })
    const cards = [updateCardTerms(data.cards[0], { ...terms, start: '2024-02-01' })]
    const next = { ...data, moves, cards }
    validate(next)
    expect(changesClosedHistory(data, next)).toBe(false)
    expect(records(next, start, '2024-05-31').map((e) => [e.date, e.sum])).toEqual([
      ['2024-01-31', -25000],
      ['2024-02-29', -40000],
      ['2024-04-30', -40000],
      ['2024-05-31', -40000],
    ])
  })
})

it.each([
  ['2026-01-01', 15, '2026-01-15'],
  ['2026-01-15', 15, '2026-01-15'],
  ['2026-12-16', 15, '2027-01-15'],
  ['2024-02-01', 31, '2024-02-29'],
  ['2026-02-28', 31, '2026-02-28'],
  ['2026-01-31', 30, '2026-02-28'],
  ['', 15, ''],
  ['2026-02-01', 0, ''],
] as const)('primo addebito dal %s il giorno %i', (start, pay, expected) => {
  expect(firstDebit(start, pay)).toBe(expected)
})
