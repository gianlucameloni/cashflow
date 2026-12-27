import { describe, it, expect } from 'vitest'
import type { Data, Move } from '../src/types'
import { blank } from '../src/data'
import { entries, forecast } from '../src/model'
import { schema, validate } from '../src/schema'
import { addCategories, renameCategory, replaceOccurrence, suggest, updateById } from '../src/financeOps'

const start = '2026-01-01'
const series: Move = {
  id: 'rent',
  account: 'visa',
  value: -25000,
  name: 'Affitto',
  category: 'Casa / Affitto',
  kind: 'expense',
  start: '2026-01-31',
  frequency: 'monthly',
}
function fixture(moves: Move[]): Data {
  const data = schema.parse({
    ...blank(),
    accounts: [
      { id: 'bank', name: 'Banca', start, value: 500000 },
      { id: 'other', name: 'Deposito', start, value: 0 },
    ],
    cards: [{ id: 'visa', name: 'Visa', start, account: 'bank', limit: 200000, close: 31, pay: 15 }],
    moves,
  })
  validate(data)
  return data
}

describe('Modifica delle ricorrenze', () => {
  it('sostituisce una sola spesa e ricalcola soltanto il relativo estratto conto', () => {
    const data = fixture(
      replaceOccurrence([series], series, '2026-02-28', 'one', {
        ...series,
        start: '2026-02-28',
        value: -28000,
      }),
    )
    const { bills, rows } = forecast(data, '2026-03')
    expect(bills.map((b) => b.sum)).toEqual([-25000, -28000, -25000])
    expect(rows[13].total).toBe(475000)
    expect(rows[14].total).toBe(447000)
    expect(rows[14].events[0].name).toBe('Addebito Visa')
  })
  it('mantiene il 31 dopo una modifica da febbraio in poi', () => {
    const moves = replaceOccurrence([series], series, '2026-02-28', 'future', {
      ...series,
      start: '2026-02-28',
      value: -30000,
    })
    const amounts = entries(fixture(moves), start, '2026-04-30').map((e) => [e.date, e.sum])
    expect(amounts).toEqual([
      ['2026-01-31', -25000],
      ['2026-02-28', -30000],
      ['2026-03-31', -30000],
      ['2026-04-30', -30000],
    ])
  })
  it('salta più occorrenze della stessa serie senza ripristinare le precedenti', () => {
    const a = replaceOccurrence([series], series, '2026-01-31', 'one')
    const b = replaceOccurrence(a, series, '2026-03-31', 'one')
    expect(entries(fixture(b), start, '2026-03-31').map((e) => e.date)).toEqual(['2026-02-28'])
  })
  it('sospende la serie senza alterare i movimenti precedenti', () => {
    const data = fixture([{ ...series, paused: true, pausedFrom: '2026-02-01' }])
    expect(entries(data, start, '2026-04-30').map((e) => e.date)).toEqual(['2026-01-31'])
  })
})

describe('Categorie e trasferimenti', () => {
  it('rinomina le sottocategorie anche nelle regole, nei budget e nelle quote', () => {
    const data = addCategories(
      fixture([{ ...series, splits: [{ category: 'Casa / Affitto', value: -25000 }] }]),
      ['Casa / Affitto'],
    )
    data.rules = [{ match: 'AFFITTO', category: 'Casa / Affitto' }]
    data.budgets = [{ id: 'home', month: '2026-01', value: 40000, category: 'Casa' }]
    const next = renameCategory(data, 'Casa', { name: 'Abitazione', icon: '🏡', color: '#112233' })
    validate(schema.parse(next))
    expect(next.budgets[0].category).toBe('Abitazione')
    expect(next.moves[0].splits?.[0].category).toBe('Abitazione / Affitto')
    expect(suggest(next, 'Pagamento affitto')?.category).toBe('Abitazione / Affitto')
  })
  it('esclude giroconti e rettifiche dalle spese', () => {
    const data = fixture([
      {
        id: 'transfer',
        account: 'bank',
        to: 'other',
        kind: 'transfer',
        value: -25000,
        start,
        name: 'Giroconto',
        category: '',
      },
      {
        id: 'check',
        account: 'bank',
        kind: 'adjustment',
        value: -100,
        start,
        name: 'Rettifica',
        category: '',
      },
    ])
    const plan = forecast(data, '2026-01')
    expect(plan.rows[0].balances).toEqual({ bank: 474900, other: 25000 })
    expect(plan.expense).toBe(0)
    expect(entries(data, start, '2026-01-31')).toEqual([])
  })
})

it('mantiene le posizioni in modifica, accoda i nuovi elementi e rimuove solo quello scelto', () => {
  const accounts = fixture([]).accounts
  const renamed = { ...accounts[0], name: 'Zeta' }
  const changed = updateById(accounts, renamed)
  expect(changed).toEqual([renamed, accounts[1]])
  expect(accounts[0].name).toBe('Banca')
  const added = { ...renamed, id: 'new', name: 'Alfa' }
  expect(updateById(changed, added)).toEqual([...changed, added])
  expect(updateById(changed, renamed, true)).toEqual([accounts[1]])
})
