import { expect, it } from 'vitest'
import { budgetIncome, budgetSummary, income, splitEntries, sum, wealthAt } from '../src/analytics'
import { blank } from '../src/data'
import { entries, forecast } from '../src/model'
import type { Move } from '../src/types'

const start = '2024-12-27'
const pay: Move = {
  id: 'pay',
  name: 'Compenso',
  account: 'a',
  kind: 'income',
  value: 150000,
  category: 'Stipendio',
  start,
  nextBudgetMonth: true,
}
const data = { ...blank(), accounts: [{ id: 'a', name: 'A', start, value: 0 }] }
const now = '2025-01-03'

it('assegna una sola volta ogni scadenza, anche tra anni e dopo un salto', () => {
  const moves: Move[] = [{ ...pay, frequency: 'monthly', skip: ['2025-02-27'] }]
  const all = entries({ ...data, moves }, start, '2025-03-31')
  expect(budgetIncome(all, '2024', now).total).toBe(0)
  expect(budgetIncome(all, '2025', now)).toMatchObject({ confirmed: 150000, expected: 300000 })
  expect(budgetIncome(all, '2025-01', now)).toMatchObject({ confirmed: 150000, expected: 0 })
  expect(budgetIncome(all, '2025-02', now).expected).toBe(150000)
  expect(budgetIncome(all, '2025-03', now).total).toBe(0)
})

it('mantiene storico, limiti, previsioni e patrimonio alla data del movimento', () => {
  const budget = { id: 'b', month: '2024-12', category: '', value: 100000 }
  const ledger = { ...data, moves: [pay] }
  const all = entries(ledger, start, '2024-12-31')
  expect(sum(all, income)).toBe(150000)
  expect(budgetIncome(all, '2024-12', now).total).toBe(0)
  expect(budgetSummary(budget, [budget], all, now)).toMatchObject({ spent: 0, reserved: 0, cap: 100000 })
  const rows = forecast(ledger, '2024-12').rows
  expect(rows[26].total).toBe(150000)
  expect(wealthAt([], rows[26]).net).toBe(150000)
  expect(forecast(ledger, '2025-01').rows[0].total).toBe(150000)
})

it('distingue entrate ordinarie, quote, accrediti in attesa, annullamenti e rimborsi', () => {
  const moves: Move[] = [
    {
      ...pay,
      status: 'pending',
      splits: [
        { category: 'A', value: 100000 },
        { category: 'B', value: 50000 },
      ],
    },
    { ...pay, id: 'cancel', status: 'cancelled' },
    { ...pay, id: 'other', nextBudgetMonth: undefined, value: 500 },
    { ...pay, id: 'refund', kind: 'refund', nextBudgetMonth: undefined },
  ]
  const all = splitEntries(entries({ ...data, moves }, start, '2024-12-31'))
  expect(budgetIncome(all, '2024-12', now).total).toBe(500)
  expect(budgetIncome(all, '2025-01', now)).toMatchObject({ confirmed: 0, expected: 150000 })
})
