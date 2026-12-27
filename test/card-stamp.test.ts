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
