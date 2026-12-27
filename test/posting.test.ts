import { test, expect } from 'vitest'
import { blank } from '../src/data'
import { forecast, entries, pendingEntries } from '../src/model'
import { bookingDate, changeState, stateAt, ruleFor, afterDays } from '../src/posting'
import { budgetSummary, wealthAt } from '../src/analytics'
import { closing, checkClosingUpdate } from '../src/closing'
import { schema, validate } from '../src/schema'
import { notificationCenter } from '../src/alerts'
import { bankReview, commitReview } from '../src/reconcile'
import type { Data, Move } from '../src/types'
const start = '2024-01-01'
const expense: Move = {
  id: 'food',
  name: 'Mercato',
  start: '2024-01-31',
  account: 'bank',
  category: 'Alimentari',
  value: -12000,
  status: 'pending',
  posting: { days: 2 },
}
function sample(...moves: Move[]): Data {
  return {
    ...blank(),
    accounts: [
      { id: 'bank', name: 'Corrente', value: 200000, start },
      { id: 'other', name: 'Riserva', value: 0, start },
    ],
    moves,
  }
}
function row(d: Data, date: string) {
  return forecast(d, date.slice(0, 7), '', true).rows[+date.slice(-2) - 1]
}
test('spesa del 31, registrazione il 2 e disponibilità del conto prima e dopo', () => {
  const d = sample(expense)
  const before = row(d, '2024-01-30')
  const jan = row(d, '2024-01-31')
  const feb = row(d, '2024-02-02')
  expect(before.total).toBe(200000)
  expect(jan).toMatchObject({ available: 188000, total: 200000, pendingCost: 12000 })
  expect(feb.total).toBe(188000)
  expect(feb.pending).toBeUndefined()
  expect(wealthAt([], jan).net).toBe(188000)
  expect(wealthAt([], feb).net).toBe(188000)
  expect(closing(d, '2024-01')).toMatchObject({ net: 188000, locked: 0, spending: 12000 })
  expect(closing(d, '2024-02').spending).toBe(0)
  const budget = { id: 'lim', category: 'Alimentari', month: '2024-01', value: 30000 }
  expect(budgetSummary(budget, [budget], entries(d, start, jan.date), jan.date)).toMatchObject({
    spent: 12000,
    remaining: 18000,
  })
  expect(feb.events[0].entry?.date).toBe('2024-01-31')
})
test('entrate in sospeso, annullamenti e avvisi per singolo conto', () => {
  const d = sample(
    { ...expense, value: 1000, posting: undefined },
    { ...expense, id: 'x', status: 'cancelled', posting: undefined },
  )
  d.booking = {
    defaults: { outgoing: 'pending', incoming: 'confirmed' },
    instruments: { bank: { outgoing: 'confirmed', incoming: 'pending', remind: 3 } },
  }
  expect(ruleFor(d, 'bank').incoming).toBe('pending')
  expect(ruleFor(d, 'other').incoming).toBe('confirmed')
  expect(row(d, '2024-02-06')).toMatchObject({ total: 200000, available: 200000 })
  expect(notificationCenter(d, '2024-02-02').alerts.filter((a) => a.kind === 'pending')).toHaveLength(0)
  expect(notificationCenter(d, '2024-02-03').alerts.filter((a) => a.kind === 'pending')).toHaveLength(1)
  expect(() => checkClosingUpdate(d, { ...d, closings: [closing(d, '2024-01')] })).toThrow(/in attesa/)
})
test('timer indipendente per occorrenza, weekend, bisestile e cambio di anno', () => {
  expect(afterDays('2024-02-28', 1)).toBe('2024-02-29')
  expect(afterDays('2024-12-27', 3, true)).toBe('2025-01-01')
  const d = sample({ ...expense, frequency: 'monthly', posting: { days: 2, weekdays: true } })
  expect(pendingEntries(d, '2024-03-01').map((e) => e.date)).toEqual(['2024-02-29'])
  expect(pendingEntries(d, '2024-03-04')).toHaveLength(0)
  expect(bookingDate(d.moves[0], '2024-02-29')).toBe('2024-03-04')
})
test('ripristino manuale interrompe il timer e rispetta le chiusure', () => {
  const day = '2024-02-03'
  expect(stateAt(expense, expense.start, day)).toBe('confirmed')
  const manual = changeState(expense, expense.start, 'pending', day)
  expect(stateAt(manual, expense.start, '2026-01-01')).toBe('pending')
  const closed = { ...sample(expense), closings: [closing(sample(expense), '2024-01')] }
  expect(() => checkClosingUpdate(closed, { ...closed, moves: [manual] })).toThrow(/consolidato/)
  const done = changeState(manual, expense.start, 'confirmed', day)
  expect(bookingDate(done, expense.start)).toBe(day)
  expect(done.posting?.origin).toBe('manual')
})
test('trasferimento tra mesi, denaro in transito e patrimonio invariato', () => {
  const d = sample({
    ...expense,
    category: '',
    kind: 'transfer',
    to: 'other',
    posting: { date: '2024-02-01', arrival: '2024-02-03' },
  })
  validate(schema.parse(d))
  for (const date of ['2024-01-31', '2024-02-01', '2024-02-02', '2024-02-03'])
    expect(wealthAt([], row(d, date)).net).toBe(200000)
  expect(row(d, '2024-02-02')).toMatchObject({ transit: 12000, balances: { bank: 188000, other: 0 } })
  expect(row(d, '2024-02-03').balances.other).toBe(12000)
  expect(closureSpend(d)).toBe(0)
  expect(() => validate({ ...d, moves: [{ ...d.moves[0], posting: { arrival: '2024-01-30' } }] })).toThrow(
    /accredito/,
  )
})
function closureSpend(d: Data) {
  return closing(d, '2024-01').spending + closing(d, '2024-02').spending
}
test.each([true, false])('plafond dal giorno di acquisto, ciclo per data contabile %s', (byBooking) => {
  const d = sample({ ...expense, account: 'card', posting: { days: 2, byBooking } })
  d.cards = [{ id: 'card', name: 'Carta', account: 'bank', start, limit: 100000, close: 31, pay: 15 }]
  expect(row(d, '2024-01-31')).toMatchObject({ cardDebt: 12000, total: 200000 })
  expect(row(d, '2024-02-15').total).toBe(byBooking ? 200000 : 188000)
  const march = row(d, '2024-03-15')
  expect(march).toMatchObject({ cardDebt: 0, total: 188000 })
  expect(wealthAt([], march).net).toBe(188000)
  expect(closureSpend(d)).toBe(12000)
})
test('abbinamento CSV dopo il weekend mantiene data di acquisto, contabile e valuta distinte', () => {
  const d = sample({ ...expense, posting: { days: 6 } })
  const item = {
    ...expense,
    id: 'csv',
    status: undefined,
    posting: undefined,
    start: '2024-02-06',
    valueDate: '2024-02-05',
  }
  const review = bankReview(d, 'bank', [item])[0]
  expect(review.targets).toHaveLength(1)
  const next = commitReview(d, [{ item, target: review.targets[0] }])
  validate(schema.parse(next))
  expect(next.moves).toHaveLength(1)
  expect(next.moves[0]).toMatchObject({
    start: expense.start,
    valueDate: item.valueDate,
    status: 'confirmed',
    posting: { origin: 'bank', date: item.start },
  })
  expect(bankReview(next, 'bank', [item])[0].targets).toHaveLength(0)
  expect(closureSpend(next)).toBe(12000)
})
