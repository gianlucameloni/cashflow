import { expect, it } from 'vitest'
import { blank } from '../src/data'
import { budgetSummary, wealthAt } from '../src/analytics'
import { closing, changesClosedHistory } from '../src/closing'
import { updateCardTerms } from '../src/financeOps'
import { entries, forecast } from '../src/model'
import { schema, validate } from '../src/schema'
import type { Data, Move } from '../src/types'

const start = '2024-01-01'
const stamp = { threshold: 7747, amount: 200 }
const terms = { account: 'bank', close: 31, pay: 15, limit: 200000 }
const purchase: Move = { id: 'm', name: 'Acquisto', category: 'Casa', account: 'card', start, value: -8000 }
function ledger(...moves: Move[]): Data {
  const d = schema.parse({
    ...blank(),
    accounts: [{ id: 'bank', name: 'Conto', value: 100000, start }],
    cards: [{ id: 'card', name: 'Carta', start, stamp, ...terms }],
    moves,
  })
  validate(d)
  return d
}

it.each([
  [7746, 0],
  [7747, 0],
  [7748, 200],
])('soglia stretta su %i centesimi dopo un rimborso', (net, duty) => {
  const d = ledger(purchase, { ...purchase, id: 'refund', name: 'Reso', kind: 'refund', value: 8000 - net })
  expect(forecast(d, '2024-01').bills[0].sum).toBe(-net - duty)
  expect(entries(d, '2024-01-31', '2024-01-31').map((e) => e.sum)).toEqual(duty ? [-duty] : [])
})

it('spesa e debito alla chiusura, poi un solo addebito e patrimonio invariato', () => {
  const d = ledger(purchase)
  const january = forecast(d, '2024-01', '', true)
  expect(january.rows[29].cardDebt).toBe(8000)
  expect(january.rows[30]).toMatchObject({ total: 100000, cardDebt: 8200 })
  expect(closing(d, '2024-01')).toMatchObject({ spending: 8200, net: 91800, cardDebt: 8200 })
  const budget = { id: 'tax', month: '2024-01', category: 'Imposte', value: 500 }
  const items = entries(d, start, '2024-01-31')
  expect(budgetSummary(budget, [budget], items, '2024-01-30')).toMatchObject({ spent: 0, reserved: 200 })
  expect(budgetSummary(budget, [budget], items, '2024-01-31')).toMatchObject({ spent: 200, reserved: 0 })
  const feb = forecast(d, '2024-02', 'bank', true)
  expect(feb.rows[14].events.map((e) => e.sum)).toEqual([-8200])
  expect(feb.bills[0].lines.map((e) => e.sum)).toEqual([-8000, -200])
  expect(feb.rows[14].cardDebt).toBe(0)
  expect(wealthAt([], feb.rows[13]).net).toBe(wealthAt([], feb.rows[14]).net)
  expect(closing(d, '2024-02').spending).toBe(0)
})

it('riconosce il bollo importato o contrassegnato ed esclude il debito iniziale', () => {
  for (const props of [{ name: 'Imposta di bollo' }, { name: 'Tributo', statementDuty: true }]) {
    const d = ledger(purchase, { ...purchase, ...props, id: 'fee', value: -200 })
    d.cards[0].openingDebt = 9000
    d.cards[0].openingDue = '2024-01-05'
    expect(forecast(d, '2024-01').bills.map((b) => b.sum)).toEqual([-9000, -8200])
    expect(entries(d, start, '2024-01-31')).toHaveLength(2)
  }
})

it('usa le condizioni alla chiusura, senza spezzare il ciclo né riaprire gennaio', () => {
  const d = ledger({ ...purchase, frequency: 'monthly' }, { ...purchase, id: 'extra', start: '2024-02-28' })
  const next = updateCardTerms(d.cards[0], {
    ...terms,
    start: '2024-02-20',
    stamp: { amount: 300, threshold: 10000 },
  })
  const after = { ...d, cards: [next] }
  expect(forecast(after, '2024-02').bills.map((b) => b.sum)).toEqual([-8200, -16300])
  expect(entries(after, '2024-02-29', '2024-02-29')[0].sum).toBe(-300)
  expect(changesClosedHistory({ ...d, closings: [closing(d, '2024-01')] }, after)).toBe(false)
  const disabled = updateCardTerms(next, { ...terms, start: '2024-03-01', stamp: undefined })
  expect(forecast({ ...d, cards: [disabled] }, '2024-03').bills.at(-1)?.sum).toBe(-8000)
})

it('tratta una previsione come impegno e non la include nei consuntivi', () => {
  const d = ledger({ ...purchase, status: 'planned' })
  expect(entries(d, start, '2024-01-31').at(-1)?.item.status).toBe('planned')
  expect(forecast(d, '2024-01').bills[0].sum).toBe(-8200)
  expect(closing(d, '2024-01')).toMatchObject({ spending: 0, cardDebt: 0, net: 100000 })
})

it('un rimborso solo previsto non annulla il bollo nel consuntivo', () => {
  const d = ledger(purchase, { ...purchase, id: 'refund', value: 1000, kind: 'refund', status: 'planned' })
  expect(closing(d, '2024-01')).toMatchObject({ spending: 8200, cardDebt: 8200 })
})

it('segue la contabilizzazione nel ciclo successivo e lascia invariata la seconda carta', () => {
  const d = ledger({ ...purchase, start: '2024-01-31', posting: { date: '2024-02-01', byBooking: true } })
  d.cards.push({ ...d.cards[0], id: 'other', stamp: undefined })
  d.moves.push({ ...purchase, account: 'other', id: 'second' })
  expect(forecast(d, '2024-02').bills.map((b) => b.sum)).toEqual([-8000, -8200])
  expect(entries(d, '2024-02-29', '2024-02-29').map((e) => e.sum)).toEqual([-200])
})

function openCycle(...moves: Move[]) {
  const data = ledger(...moves)
  Object.assign(data.cards[0], { openingDebt: 60000, openingDue: '2024-02-15', openingInCycle: true })
  validate(data)
  return data
}

it('primo ciclo aperto, bollo alla chiusura e un solo pagamento senza duplicare la spesa iniziale', () => {
  const d = openCycle()
  const jan = forecast(d, '2024-01')
  expect(jan.rows[29].cardDebt).toBe(60000)
  expect(jan.rows[30].cardDebt).toBe(60200)
  expect(closing(d, '2024-01')).toMatchObject({ spending: 200, net: 39800, cardDebt: 60200 })
  const items = entries(d, '2024-01-31', '2024-02-29')
  expect(items.map((e) => e.sum)).toEqual([-200])
  const b = { id: 'tax', category: 'Imposte', month: '2024-01', value: 1000 }
  expect(budgetSummary(b, [b], items, '2024-01-30')).toMatchObject({ spent: 0, reserved: 200 })
  const feb = forecast(d, '2024-02', 'bank')
  expect(feb.rows[14].events.map((e) => e.sum)).toEqual([-60200])
  expect(feb.rows[14].cardDebt).toBe(0)
  expect(wealthAt([], feb.rows[13]).net).toBe(wealthAt([], feb.rows[14]).net)
  expect(closing(d, '2024-02').spending).toBe(0)
  expect(() => validate({ ...d, cards: [{ ...d.cards[0], openingDue: '2024-01-25' }] })).toThrow()
})

it('aggrega debito iniziale, acquisti e rimborsi del medesimo ciclo, rispetta la soglia e il bollo importato', () => {
  const d = openCycle({ ...purchase, value: -1000 })
  d.cards[0].openingDebt = 6747
  const totals = () => forecast(d, '2024-02').bills.map((b) => b.sum)
  expect(totals()).toEqual([-7747])
  d.cards[0].openingDebt++
  expect(totals()).toEqual([-7948])
  d.moves.push({ ...purchase, id: 'refund', kind: 'refund', value: 1 })
  expect(totals()).toEqual([-7747])
  d.moves[0].value = -2000
  d.moves.push({ ...purchase, id: 'manual', name: 'Bollo', value: -200 })
  expect(totals()).toEqual([-8947])
  expect(entries(d, start, '2024-01-31').some((e) => e.item.automaticStamp)).toBe(false)
  d.cards[0].openingInCycle = false
  expect(totals()).toEqual([-6748, -2199])
})

it('mantiene la data scelta e separa le spese del ciclo successivo anche a cavallo di mese', () => {
  const d = openCycle({ ...purchase, start: '2024-02-05' }, { ...purchase, id: 'next', start: '2024-02-06' })
  Object.assign(d.cards[0], { start: '2024-01-27', close: 5, openingDue: '2024-02-20' })
  expect(forecast(d, '2024-01').rows.at(-1)?.cardDebt).toBe(60000)
  const feb = forecast(d, '2024-02')
  expect(feb.bills.map((b) => [b.date, b.sum])).toEqual([
    ['2024-02-20', -68200],
    ['2024-03-15', -8200],
  ])
  expect(entries(d, '2024-02-05', '2024-02-05').map((e) => [e.pay, e.sum])).toEqual([
    ['2024-02-20', -8000],
    ['2024-02-20', -200],
  ])
  d.payments['card:2024-02-05'] = { date: '2024-02-22', paid: true }
  expect(forecast(d, '2024-02').rows[21].events.map((e) => e.sum)).toEqual([-68200])
})
