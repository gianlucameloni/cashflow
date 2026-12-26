import { expect, test } from 'vitest'
import { blank } from '../src/data'
import { bankReview, bankReference, commitReview } from '../src/reconcile'
import { entries, forecast } from '../src/model'
import { closing } from '../src/closing'
import { validate } from '../src/schema'
import { emptyInvest } from '../src/invest'
import { previewTrades, suggestColumns } from '../src/brokerParser'
import type { Data, Move } from '../src/types'
const start = '2024-01-01'
const make = (patch: Partial<Move> = {}): Move => ({
  id: 'm',
  name: 'Affitto',
  category: 'Casa',
  account: 'a',
  start,
  value: -40000,
  ...patch,
})
function example(moves: Move[] = []): Data {
  return {
    ...blank(),
    accounts: [
      { id: 'a', name: 'Banca', start, value: 100000 },
      { id: 'b', name: 'Riserva', start, value: 0 },
    ],
    moves,
  }
}

test('la conferma del 29 febbraio sostituisce solo una rata e blocca doppi abbinamenti', () => {
  const data = example([make({ start: '2024-01-31', frequency: 'monthly', status: 'planned' })])
  const [line] = bankReview(data, 'a', [make({ id: 'row', start: '2024-03-01', value: -45000 })])
  const pick = { item: line.item, target: line.targets[0] }
  expect(pick.target.date).toBe('2024-02-29')
  expect(() => commitReview(data, [pick, pick])).toThrow('più righe')
  const next = commitReview(data, [pick])
  validate(next)
  expect(data.moves[0].skip).toBeUndefined()
  expect(next.moves[0].skip).toEqual(['2024-02-29'])
  expect(closing(next, '2024-03')).toMatchObject({ spending: 45000, net: 55000 })
  expect(
    entries(next, start, '2024-03-31')
      .map((e) => e.date)
      .sort(),
  ).toEqual(['2024-01-31', '2024-03-01', '2024-03-31'])
  expect(bankReview(next, 'a', [line.item])[0].reason).toContain('duplicato')
})
test('un bonifico su due estratti diventa un unico giroconto', () => {
  const data = example([make({ name: 'Bonifico a riserva' })])
  const [line] = bankReview(data, 'b', [
    make({ id: 'incoming', account: 'b', name: 'Accredito', value: 40000 }),
  ])
  const next = commitReview(data, [{ item: line.item, target: line.targets[0] }])
  validate(next)
  expect(next.moves).toHaveLength(1)
  expect(closing(next, '2024-01')).toMatchObject({ income: 0, spending: 0, net: 100000 })
  expect(forecast(next, '2024-01').rows[0].balances).toEqual({ a: 60000, b: 40000 })
  expect(bankReview(next, 'b', [line.item])[0].reason).toContain('Giroconto')
})
test('saldo carta abbinato al pagamento, senza una seconda spesa', () => {
  const data = example([make({ account: 'c' })])
  data.cards = [{ id: 'c', name: 'Visa', account: 'a', start, close: 31, pay: 15, limit: 100000 }]
  const [line] = bankReview(data, 'a', [make({ id: 'bill', start: '2024-02-16', name: 'Carta' })])
  expect(line.targets[0].type).toBe('bill')
  const next = commitReview(data, [{ item: line.item, target: line.targets[0] }])
  expect(closing(next, '2024-02')).toMatchObject({ net: 60000, spending: 0, cardDebt: 0 })
  expect(forecast(next, '2024-02').rows[14].total).toBe(100000)
  expect(bankReview(next, 'c', [{ ...line.item, account: 'c', value: 40000 }])[0].reason).toContain(
    'Saldo carta',
  )
})
test('il confronto non rettifica i saldi e la classificazione richiede uno storico coerente', () => {
  const data = example([make({ name: 'POS Negozio 00001', merchant: 'Negozio' })])
  const next = bankReference(data, 'a', start, 70000)
  validate(next)
  expect(closing(next, '2024-01')).toEqual(closing(data, '2024-01'))
  const item = make({ name: 'POS Negozio 00002', start: '2024-01-31', category: '' })
  const [first, second] = bankReview(next, 'a', [item, item])
  expect(first.item).toMatchObject({ category: 'Casa', merchant: 'Negozio' })
  expect(second.reason).toBe('Possibile duplicato')
})
test('riconosce una rata PAC e il totale comprensivo di commissioni sul conto', () => {
  const data = example()
  const inv = {
    ...emptyInvest(),
    portfolios: [{ id: 'p', account: 'a', name: 'Directa' }],
    instruments: [
      {
        id: 'i',
        name: 'ETF',
        market: 'XMIL',
        ticker: 'SWDA',
        isin: 'IE00B4L5Y983',
        symbol: 'SWDA',
        provider: 'manual' as const,
        assetClass: 'Azioni',
        region: 'Mondo',
      },
    ],
    plans: [{ id: 'pac', portfolio: 'p', instrument: 'i', start, amount: 20000, fees: 150 }],
  }
  const row = {
    Data: '03/01/2024',
    Operazione: 'Acquisto',
    Ticker: 'SWDA',
    Quantità: '2',
    Prezzo: '100',
    Commissioni: '1,5',
  }
  const [trade] = previewTrades(inv, 'p', [row], suggestColumns(Object.keys(row)), start)
  expect(trade.plans[0]).toMatchObject({ due: start, plan: 'pac' })
  inv.trades.push({ ...trade.trade, plan: 'pac', due: start })
  data.invest = inv
  validate(data)
  const [line] = bankReview(data, 'a', [make({ start: '2024-01-03', value: -20150 })])
  expect(line.reason).toContain('eseguito')
  expect(forecast(data, '2024-01').rows.at(-1)!.total).toBe(79850)
})
