import { describe, it, expect } from 'vitest'
import type { Data } from '../src/types'
import type { Lock, Rate, Duty } from '../src/yieldTypes'
import { schema, validate } from '../src/schema'
import { blank } from '../src/data'
import { project, openingState, exitQuote } from '../src/yields'
import { forecast, entries } from '../src/model'

const start = '2024-02-15'
const lock: Lock = {
  id: 'term',
  account: 'bank',
  name: 'Deposito',
  value: 1000000,
  rate: 3.65,
  tax: 0,
  basis: 365,
  start: '2024-01-01',
  end: '2024-04-01',
  interval: 1,
  notice: 0,
  release: 'partial',
  paid: 'keep',
  pending: 'keep',
  opening: { date: start },
}
const rate: Rate = { id: 'rate', account: 'bank', start, rate: 3.65, tax: 0, basis: 365, interval: 1 }
const duty: Duty = {
  id: 'stamp',
  account: 'bank',
  start,
  interval: 1,
  kind: 'fixed',
  base: 'average',
  value: 3660,
  fee: 10,
}
function ledger(fields: Partial<Data>): Data {
  const data = schema.parse({
    ...blank(),
    accounts: [{ id: 'bank', start, value: 1000000, name: 'Deposito' }],
    ...fields,
  })
  validate(data)
  return data
}
describe('Vincoli e interessi iniziali', () => {
  it('starts on the original schedule without creating principal or booking earlier coupons', () => {
    const data = ledger({ locks: [lock] })
    const state = openingState(lock)
    expect(state.paid).toBe(3100)
    expect(state.pending).toBeCloseTo(1400)
    expect(state.lastPaid).toBe('2024-02-01')
    expect(project(data, start).events).toEqual([])
    expect(forecast(data, '2024-02').rows[14]).toMatchObject({ available: 0, total: 1000000, accrued: 1500 })
    expect(entries(data, lock.start, '2024-02-29')).toEqual([])
    expect(project(data, '2024-03-01').events.map((e) => e.sum)).toEqual([2900])
  })
  it('applies entered gross and earlier release to the outstanding principal, retaining the coupon schedule', () => {
    const l = {
      ...lock,
      opening: { date: start, remaining: 500000, gross: 423, paid: 1400 },
      exits: [{ date: '2024-02-07', value: 500000 }],
    }
    const data = ledger({ locks: [l] })
    expect(project(data, start).days.at(-1)).toMatchObject({
      balance: 1000000,
      locked: 500000,
      free: 500000,
      accrued: 473,
    })
    expect(project(data, '2024-03-01').events.map((e) => e.sum)).toEqual([1173])
    const now = { date: '2024-02-16', value: 500000 }
    expect(exitQuote(l, now).net).toBe(1873)
    const all = ledger({ locks: [{ ...l, exits: [...l.exits, now] }] })
    expect(project(all, lock.end).events.map((e) => e.sum)).toEqual([500000, 473])
  })
  it('respects a bank statement last coupon, zero overrides and an advance already paid', () => {
    const l = { ...lock, opening: { date: start, lastPaid: '2024-02-05', paid: 0 } }
    expect(openingState(l).pending).toBeCloseTo(1000)
    expect(openingState(l).paid).toBe(0)
    const d = ledger({
      locks: [
        {
          ...lock,
          interval: -1,
          opening: { date: start, paid: 8500 },
          paid: 'recover',
          exits: [{ date: '2024-02-16', value: 1000000 }],
        },
      ],
    })
    expect(project(d, lock.end).events.map((e) => e.sum)).toEqual([1000000, -8500])
  })
  it('supports nominal residual only and rejects contradictory amounts and dates', () => {
    expect(openingState({ ...lock, opening: { date: start, remaining: 300000 } })).toMatchObject({
      base: 300000,
      original: 300000,
    })
    expect(() =>
      ledger({
        locks: [
          {
            ...lock,
            opening: { date: start, remaining: 800000 },
            exits: [{ date: '2024-02-05', value: 300000 }],
          },
        ],
      }),
    ).toThrow()
    expect(() => ledger({ locks: [{ ...lock, opening: { date: '2024-03-01' } }] })).toThrow()
    expect(() => ledger({ locks: [{ ...lock, opening: undefined }] })).toThrow()
  })
})
describe('Modifiche con decorrenza', () => {
  it('keeps past daily estimates and previous payments, including on an existing term', () => {
    const old = ledger({ locks: [lock] })
    const l = {
      ...lock,
      changes: [
        { date: '2024-03-15', rate: 7.3, basis: lock.basis, tax: 0, paid: lock.paid, pending: lock.pending },
      ],
    }
    const updated = ledger({ locks: [l] })
    expect(project(updated, '2024-03-14')).toEqual(project(old, '2024-03-14'))
    expect(project(updated, l.end).events.map((e) => e.sum)).toEqual([2900, 4800, 1000000])
    expect(exitQuote(l, { date: '2024-03-16', value: 1000000 }).net).toBe(7600)
  })
  it('keeps a removed penalty at zero after a JSON round trip', () => {
    const l = {
      ...lock,
      fixed: 100,
      changes: [
        {
          date: '2024-02-20',
          rate: 3.65,
          basis: lock.basis,
          tax: 0,
          paid: lock.paid,
          pending: lock.pending,
          fixed: undefined,
        },
      ],
    }
    const saved = ledger(JSON.parse(JSON.stringify({ locks: [l] }))).locks![0]
    expect(exitQuote(saved, { date: '2024-02-19', value: 1000000 }).penalty).toBe(100)
    expect(exitQuote(saved, { date: '2024-02-20', value: 1000000 }).penalty).toBe(0)
  })
  it('retains historic off-cycle payments on legacy changes of tax or duty', () => {
    const old = ledger({
      rates: [rate, { ...rate, start: '2024-02-22', id: 'r2', tax: 10 }],
      duties: [duty, { ...duty, start: '2024-02-22', id: 'd2', fee: 50, value: 7320 }],
    })
    expect(project(old, '2024-02-21').events.map((e) => e.sum)).toEqual([700, -70, -10])
  })
  it('carries unposted interest, charges withholding at payment and posts only one periodic fee', () => {
    const old = ledger({ rates: [{ ...rate, carry: 500 }], duties: [duty] })
    const next = ledger({
      ...old,
      rates: [
        ...old.rates!,
        { ...rate, start: '2024-02-22', id: 'r2', continuation: true, tax: 10, rate: 7.3 },
      ],
      duties: [duty, { ...duty, start: '2024-02-22', id: 'd2', continuation: true, fee: 50, value: 7320 }],
    })
    expect(project(next, '2024-02-21')).toEqual(project(old, '2024-02-21'))
    expect(project(next, '2024-02-29').events.map((e) => e.sum)).toEqual([2800, -280, -230, -50])
  })
})
