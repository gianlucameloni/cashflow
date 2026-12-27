import { expect, it } from 'vitest'
import { blank } from '../src/data'
import { cashStart, observedFrom, wealthStart } from '../src/monitoring'

it('rispetta il saldo iniziale zero e il periodo più recente scelto per il singolo conto', () => {
  const data = blank()
  expect(cashStart(data)).toBeUndefined()
  data.accounts = [
    { id: 'later', name: 'B', start: '2026-03-20', value: 100 },
    { id: 'first', name: 'A', start: '2026-01-31', value: 0 },
  ]
  expect(cashStart(data)).toBe('2026-01-31')
  expect(observedFrom('2026-01-01', cashStart(data, 'later'))).toBe('2026-03-20')
  expect(observedFrom('2026-04-01', cashStart(data))).toBe('2026-04-01')
})

it('una valutazione precedente estende solo lo storico patrimoniale', () => {
  const data = blank()
  data.accounts = [{ id: 'a', name: 'A', start: '2026-01-01', value: 100 }]
  data.assets = [
    { id: 'b', name: 'B', debt: false, kind: 'Altro', history: [{ date: '2025-11-15', value: 500 }] },
  ]
  expect(wealthStart(data)).toBe('2025-11-15')
  expect(cashStart(data)).toBe('2026-01-01')
})
