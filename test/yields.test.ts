import { it, expect, describe } from 'vitest'
import { blank } from '../src/data'
import { forecast, entries } from '../src/model'
import { project, freeYield, exitQuote } from '../src/yields'
import { schema, validate } from '../src/schema'
import type { Data } from '../src/types'
import type { Rate, Lock } from '../src/yieldTypes'
const start = '2024-01-01'
const rate: Rate = { id: 'rate', account: 'a', start, basis: 365, interval: 1, rate: 3.65, tax: 26 }
const lock: Lock = {
  ...rate,
  id: 'lock',
  name: 'Vincolo',
  value: 400000,
  end: '2024-02-01',
  interval: 0,
  release: 'partial',
  notice: 0,
  paid: 'keep',
  pending: 'keep',
}
function ledger(patch: Partial<Data>): Data {
  const data = schema.parse({
    ...blank(),
    accounts: [
      { id: 'a', name: 'Primo', start, value: 1000000 },
      { id: 'b', name: 'Altro', start, value: 0 },
    ],
    ...patch,
  })
  validate(data)
  return data
}
describe('Giacenza remunerata', () => {
  it('changes value balance independently of posting date, rounds once on settlement, does not rebook actuals', () => {
    const data = ledger({
      rates: [rate],
      moves: [
        {
          id: 'm',
          account: 'a',
          start: '2024-01-11',
          valueDate: '2024-01-15',
          name: 'Entrata',
          category: 'Altro',
          value: 500000,
        },
      ],
    })
    const p = project(data, '2024-01-31')
    expect(p.days.find((d) => d.account === 'a' && d.date === '2024-01-11')).toMatchObject({
      balance: 1500000,
      eligible: 1000000,
    })
    expect(p.events.map((e) => e.sum)).toEqual([3950, -1027])
    expect(forecast(data, '2024-01', 'a', true).rows.at(-1)).toMatchObject({ total: 1500000, accrued: 2923 })
    expect(forecast(data, '2024-01', 'a').rows.at(-1)!.total).toBe(1502923)
    const confirmed = ledger({
      ...data,
      moves: [
        ...data.moves,
        ...p.events.map((e, i) => ({
          id: 'settled' + i,
          name: 'Bank',
          account: e.account,
          start: e.date,
          value: e.sum,
          category: 'Interessi',
          yieldKey: e.key,
        })),
      ],
    })
    expect(forecast(confirmed, '2024-01', 'a', true).rows.at(-1)).toMatchObject({
      total: 1502923,
      accrued: 0,
    })
    expect(entries(confirmed, start, '2024-01-31')).toHaveLength(3)
    expect(project(confirmed, '2024-02-01').days.at(-2)?.eligible).toBe(1502923)
  })
  it('handles progressive and whole-balance brackets with qualifying minimum and cap', () => {
    const r = { ...rate, rate: 2, min: 100, max: 300000, tiers: [{ from: 100000, rate: 1 }] }
    expect(freeYield(r, 99).annual).toBe(0)
    expect(freeYield(r, 400000).annual).toBe(4000)
    expect(freeYield({ ...r, mode: 'threshold' }, 400000).annual).toBe(3000)
  })
  it('covers leap year, promo expiry, history, threshold exemption and costs', () => {
    const data = ledger({
      rates: [
        { ...rate, rate: 3.66, basis: 'actual', end: '2024-02-29', compound: false },
        { ...rate, id: 'next', start: '2024-03-01', rate: 1.825 },
      ],
      duties: [
        {
          id: 'd',
          account: 'a',
          start,
          interval: 12,
          kind: 'fixed',
          base: 'average',
          threshold: 500000,
          value: 3420,
          fee: 90,
        },
        {
          id: 'e',
          account: 'b',
          start,
          interval: 12,
          kind: 'fixed',
          base: 'average',
          threshold: 500000,
          value: 3420,
        },
      ],
    })
    const p = project(data, '2024-12-31')
    expect(
      p.events
        .filter((e) => e.kind === 'interest')
        .slice(0, 3)
        .map((e) => e.sum),
    ).toEqual([3100, 2900, 1550])
    expect(p.events.filter((e) => ['stamp', 'fee'].includes(e.kind)).map((e) => e.sum)).toEqual([-3420, -90])
  })
  it('charges only proportional stamp on a deposit, or costs alone if bank pays', () => {
    const d = ledger({
      duties: [{ id: 'd', account: 'a', start, interval: 12, kind: 'percent', base: 'closing', value: 0.2 }],
    })
    expect(project(d, '2024-12-31').events[0].sum).toBe(-2000)
    expect(
      project(ledger({ duties: [{ ...d.duties![0], kind: 'bank', fee: 25 }] }), '2024-12-31').events.map(
        (e) => e.sum,
      ),
    ).toEqual([-25])
  })
})
describe('Vincoli', () => {
  it('excludes locked principal from free yield, even when principal and interest go to another account', () => {
    const d = ledger({ rates: [rate], locks: [{ ...lock, payout: 'b', destination: 'b' }] })
    const jan = forecast(d, '2024-01')
    expect(jan.rows[0]).toMatchObject({ available: 600000, total: 1000000 })
    expect(jan.income).toBe(1860)
    const feb = forecast(d, '2024-02')
    expect(feb.rows[0].balances).toEqual({ a: 601376, b: 400918 })
    expect(feb.rows[0].total).toBe(feb.rows[0].available)
    expect(forecast(d, '2024-02', 'b').income).toBe(1240)
    expect(forecast(d, '2024-02', '', true).rows[0].total).toBe(1000000)
  })
  it('releases only the requested portion after notice and charges penalties once', () => {
    const exit = { date: '2024-01-06', value: 200000 }
    const l: Lock = {
      ...lock,
      notice: 5,
      exits: [exit],
      pending: 'reprice',
      earlyRate: 1.825,
      fixed: 10,
      percent: 0.1,
    }
    const p = project(ledger({ locks: [l] }), '2024-02-01')
    expect(exitQuote(l, exit)).toMatchObject({ date: '2024-01-11', gross: 100, net: -136, penalty: 210 })
    expect(p.events.filter((e) => e.date === '2024-01-11').map((e) => e.sum)).toEqual([
      200000, 100, -26, -210,
    ])
    expect(p.days.filter((d) => d.account === 'a')[9].locked).toBe(400000)
    expect(p.days.filter((d) => d.account === 'a')[10].locked).toBe(200000)
    expect(p.days.at(-2)).toMatchObject({ locked: 0, balance: 1000323 })
  })
  it('recovers advance coupons on full exit without a second payment at maturity', () => {
    const l: Lock = { ...lock, interval: -1, paid: 'recover', exits: [{ date: '2024-01-15', value: 400000 }] }
    expect(project(ledger({ locks: [l] }), '2024-02-01').events.map((e) => e.sum)).toEqual([
      400000, 1240, -322, 400000, -918,
    ])
  })
  it('capitalizes net coupons, then renews until the configured limit', () => {
    const l: Lock = { ...lock, interval: 1, compound: true, renew: true, renewUntil: '2024-02-01' }
    const p = project(ledger({ locks: [l] }), '2024-03-03')
    expect(p.events.find((e) => e.kind === 'renew')?.sum).toBe(400918)
    expect(p.events.find((e) => e.kind === 'release')?.date).toBe('2024-03-03')
    expect(p.days.at(-2)?.locked).toBe(0)
  })
  it('rejects invalid withdrawals, ambiguous terms and unknown accounts, accepts existing backups', () => {
    expect(() =>
      ledger({ locks: [{ ...lock, release: 'none', exits: [{ date: '2024-01-03', value: 1 }] }] }),
    ).toThrow()
    expect(() => ledger({ rates: [rate, { ...rate, id: 'dupe' }] })).toThrow()
    expect(() => ledger({ locks: [{ ...lock, payout: 'invalid' }] })).toThrow()
    expect(schema.parse(blank())).toEqual(blank())
  })
})
it('changes rate mid-month without settling before month end', () => {
  const d = ledger({ rates: [rate, { ...rate, id: 'next', start: '2024-01-15', rate: 7.3 }] })
  const payments = project(d, '2024-01-31').events
  expect(payments.map((e) => e.sum)).toEqual([4800, -1248])
  expect(payments.every((e) => e.date === '2024-01-31')).toBe(true)
})
it('on release, remunerates the destination instead of the source regardless of account order', () => {
  const d = ledger({
    rates: [rate, { ...rate, id: 'b-rate', account: 'b' }],
    locks: [{ ...lock, rate: 0, destination: 'b' }],
  })
  for (const accounts of [d.accounts, [...d.accounts].reverse()]) {
    const days = project({ ...d, accounts }, '2024-02-01').days.slice(-2)
    expect(days.find((x) => x.account === 'a')?.eligible).toBe(601376)
    expect(days.find((x) => x.account === 'b')?.eligible).toBe(400000)
  }
})

it('separa preavviso, uscita dal deposito e accredito sul conto', () => {
  const d = ledger({
    locks: [
      {
        ...lock,
        destination: 'b',
        transferDays: 2,
        notice: 2,
        exits: [{ date: '2024-01-28', value: 100000 }],
      },
    ],
  })
  const jan = forecast(d, '2024-01', '', true).rows
  expect(jan[28].locked?.a).toBe(400000)
  expect(jan[29]).toMatchObject({ total: 900000, transit: 100000, balances: { b: 0 } })
  const feb = forecast(d, '2024-02', '', true).rows
  expect(feb[0]).toMatchObject({ transit: 300000, balances: { a: 600000, b: 100000 } })
  expect(feb[2]).toMatchObject({ total: 1000000, balances: { b: 400000 } })
  expect(feb[2].transit).toBeUndefined()
})
