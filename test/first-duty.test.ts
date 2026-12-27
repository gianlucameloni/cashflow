import { expect, it } from 'vitest'
import { blank } from '../src/data'
import { entries, forecast } from '../src/model'
import { budgetSummary, wealthAt } from '../src/analytics'
import { notificationCenter } from '../src/alerts'
import { schema, validate } from '../src/schema'
import { project } from '../src/yields'
import { closing, checkClosingUpdate } from '../src/closing'

const start = '2026-12-27'
function setup(firstPeriodStart?: string) {
  const d = schema.parse({
    ...blank(),
    accounts: [
      { id: 'a', name: 'Deposito', start, value: 1121000 },
      { id: 'b', name: 'Altro conto', start, value: 100000 },
    ],
    locks: [
      {
        id: 'l',
        account: 'a',
        name: 'Contratto',
        value: 1120000,
        start: '2025-11-05',
        opening: { date: start },
        end: '2028-11-05',
        tax: 26,
        rate: 1,
        basis: 365,
        interval: 0,
        release: 'partial',
        notice: 0,
        paid: 'keep',
        pending: 'keep',
      },
    ],
    duties: [
      {
        id: 'd',
        account: 'a',
        start,
        interval: 12,
        kind: 'percent',
        base: 'closing',
        firstPeriodStart,
        value: 0.2,
      },
    ],
  })
  validate(d)
  return d
}
it('recupera solo i giorni del primo bollo e avvisa sul conto interessato senza creare storico', () => {
  const old = setup()
  expect(project(old, '2026-12-31').events.at(-1)).toMatchObject({
    sum: -31,
    stampParts: [{ days: 5, unconfirmed: true }],
  })
  const d = setup('2026-01-01')
  const rows = forecast(d, '2026-12').rows
  expect(rows[25].total).toBe(0)
  expect(rows[29].free?.a).toBe(1000)
  expect(rows[30]).toMatchObject({ available: 98758, free: { a: -1242 }, balances: { a: 1118758 } })
  expect(rows[30].events[0].yieldEvent).toMatchObject({
    sum: -2242,
    stampParts: [{ days: 365, basis: 1121000, rate: 0.2 }],
  })
  expect(notificationCenter(d, start).alerts).toContainEqual(
    expect.objectContaining({ kind: 'shortfall', account: 'a', date: '2026-12-31', amount: 1242 }),
  )
  expect(notificationCenter(old, start).alerts.some((a) => a.kind === 'shortfall')).toBe(false)
  const budget = { id: 't', month: '2026-12', value: 5000, category: 'Imposte' }
  expect(budgetSummary(budget, [budget], entries(d, '2026-01-01', '2026-12-31'), start)).toMatchObject({
    spent: 0,
    reserved: 2242,
  })
  expect(wealthAt([], rows[29]).net - wealthAt([], rows[30]).net).toBe(2242)
  expect(
    project(d, '2027-12-31')
      .events.filter((e) => e.kind === 'stamp')
      .map((e) => e.sum),
  ).toEqual([-2242, -2238])
  d.moves.push({
    id: 'm',
    account: 'a',
    start: '2026-12-31',
    name: 'Bollo registrato',
    category: 'Imposte',
    value: -2242,
    yieldKey: rows[30].events[0].yieldEvent!.key,
  })
  expect(forecast({ ...d }, '2026-12').rows[30].free?.a).toBe(-1242)
  expect(entries({ ...d }, start, '2026-12-31')).toHaveLength(1)
})
it('gestisce il primo trimestre parziale e il bisestile, protegge periodi e soglie senza storico', () => {
  const d = setup('2026-10-01')
  const duty = d.duties![0]
  duty.interval = 3
  expect(project(d, '2026-12-31').events.at(-1)).toMatchObject({ sum: -565, stampParts: [{ days: 92 }] })
  expect(() => setup('2025-12-31')).toThrow()
  expect(() => setup('2026-12-28')).toThrow()
  for (const patch of [{ base: 'average' as const }, { threshold: 100 }, { firstPeriodStart: '2026-09-30' }])
    expect(() => validate({ ...d, duties: [{ ...duty, ...patch }] })).toThrow()
  const before = setup()
  before.closings = [closing(before, '2026-12')]
  expect(() => checkClosingUpdate(before, { ...before, duties: d.duties })).toThrow()
  const date = '2024-02-29'
  const leap = {
    ...blank(),
    accounts: [{ id: 'a', name: 'Conto', start: date, value: 1000000 }],
    duties: [{ ...duty, start: date, interval: 1, firstPeriodStart: '2024-02-01' }],
  }
  validate(leap)
  expect(project(leap, date).events[0]).toMatchObject({
    sum: -158,
    stampParts: [{ days: 29, yearDays: 366 }],
  })
})
it('un avviso di soglia non nasconde il successivo ammanco e un giroconto lo copre', () => {
  const d = setup('2026-01-01')
  d.accounts[0].min = 2000
  expect(notificationCenter(d, start).alerts.map((a) => a.kind)).toEqual(['cash', 'shortfall'])
  const transfer = {
    id: 'm',
    account: 'b',
    to: 'a',
    start: '2026-12-31',
    name: 'Bonifico',
    category: 'Altro',
    value: -1300,
  }
  expect(
    notificationCenter({ ...d, moves: [transfer] }, start).alerts.some((a) => a.kind === 'shortfall'),
  ).toBe(false)
  const simple = { ...blank(), accounts: d.accounts, moves: [{ ...transfer, value: -110000 }] }
  expect(notificationCenter(simple, start).alerts).toContainEqual(
    expect.objectContaining({ kind: 'shortfall', account: 'b', amount: 10000 }),
  )
})
