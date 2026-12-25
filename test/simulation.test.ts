import { describe, expect, it } from 'vitest'
import { blank } from '../src/data'
import {
  budgetReserves,
  capacities,
  forgone,
  ladder,
  maturity,
  quote,
  simulationBase,
} from '../src/simulation'
import type { Data } from '../src/types'
import { sum } from '../src/analytics'

const start = '2024-01-01'
function fixture(): Data {
  const d = blank()
  d.accounts = [{ id: 'a', start, name: 'Conto', value: 100000, min: 10000 }]
  return d
}
const standard = { margin: 0, budgetShare: 100, uplift: 0, uncertainShare: 100 }

describe('capitale vincolabile', () => {
  it('ignora le entrate incerte solo nello scenario prudente e conserva la riserva', () => {
    const d = fixture()
    d.moves = [
      {
        id: '1',
        account: 'a',
        name: 'Premio',
        category: 'Stipendio',
        start: '2024-01-04',
        value: 15000,
        status: 'planned',
      },
      { id: '2', account: 'a', name: 'Cena', category: 'Altro', start: '2024-01-05', value: -25000 },
      { id: '3', account: 'a', name: 'Affitto', category: 'Casa', start: '2024-02-01', value: -40000 },
    ]
    const base = simulationBase(d, 'a', start)
    const [one, three] = capacities(base, d.accounts[0], standard)
    expect(one.capacity).toBe(80000)
    expect(one.minimum.date).toBe('2024-01-05')
    expect(three.capacity).toBe(40000)
    const prudent = capacities(base, d.accounts[0], {
      ...standard,
      margin: 3000,
      uncertainShare: 0,
      uplift: 10,
    })
    expect(prudent[0].capacity).toBe(59500)
    expect(prudent[1].capacity).toBe(15500)
  })
  it('non duplica il residuo annuale o di categoria, le spese su carta o i riporti futuri', () => {
    const d = fixture()
    d.cards = [{ id: 'c', account: 'a', name: 'Visa', start, pay: 15, close: 31, limit: 80000 }]
    d.moves = [
      { id: 'd', account: 'c', name: 'Cena', category: 'Cibo / Cena', start: '2024-01-15', value: -5000 },
    ]
    d.budgets = [
      { id: 'jan', month: '2024-01', category: '', value: 20000 },
      { id: 'feb', month: '2024-02', category: '', value: 20000, rollover: true },
      { id: 'category', month: '2024-01', category: 'Cibo', value: 12000 },
      { id: 'annual', month: '2024', category: 'Cibo', value: 30000 },
      { id: 'all', month: '2024', category: '', value: 40000 },
    ]
    const reserve = budgetReserves(d, start, '2024-12-31')
    expect(sum(reserve, (r) => r.value)).toBe(35000)
    const [jan, mar] = capacities(simulationBase(d, 'a', start), d.accounts[0], standard)
    expect(jan.capacity).toBe(75000)
    expect(mar.capacity).toBe(50000)
  })
  it('rispetta vincoli esistenti, scadenze e soglia senza contare interessi liberi', () => {
    const d = fixture()
    d.locks = [
      {
        id: 'lock',
        value: 30000,
        account: 'a',
        name: 'Test',
        start,
        end: '2024-02-01',
        interval: 0,
        basis: 365,
        rate: 0,
        tax: 0,
        notice: 0,
        paid: 'keep',
        pending: 'keep',
        release: 'none',
      },
    ]
    d.rates = [{ id: 'rate', account: 'a', start, interval: 1, basis: 365, rate: 10, tax: 0 }]
    d.moves = [
      { id: 'd', account: 'a', name: 'Affitto', category: 'Casa', start: '2024-02-02', value: -40000 },
    ]
    const [jan, mar] = capacities(simulationBase(d, 'a', start), d.accounts[0], standard)
    expect(jan.capacity).toBe(60000)
    expect(mar.capacity).toBe(50000)
  })
  it('stima il mancato rendimento solo sulla quota effettivamente remunerata', () => {
    const d = fixture()
    d.rates = [{ id: 'r', account: 'a', start, rate: 3.65, max: 80000, tax: 0, basis: 365, interval: 3 }]
    expect(forgone(d, 'a', start, '2024-02-01', 20000)).toBe(0)
    expect(forgone(d, 'a', start, '2024-02-01', 30000)).toBe(31)
  })
  it('gestisce il 29 febbraio e ripartisce tutti i centesimi senza reinvestirli', () => {
    const offer = { rate: 3.65, annualCost: 0, fixed: 100, tax: 20, basis: 365 as const }
    expect(maturity('2024-01-31', 1)).toBe('2024-02-29')
    expect(quote(start, '2024-02-01', 100000, offer)).toMatchObject({
      days: 31,
      gross: 310,
      tax: 62,
      costs: 100,
      net: 148,
    })
    const plan = ladder('2024-01-31', 6, 100001, offer, [1, 2, 3])
    expect(plan.map((l) => l.end)).toEqual(['2024-03-31', '2024-05-31', '2024-07-31'])
    expect(sum(plan, (l) => l.value)).toBe(100001)
    expect(sum(plan, (l) => l.costs)).toBe(300)
  })
})
