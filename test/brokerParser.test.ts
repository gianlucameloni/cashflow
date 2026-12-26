import { test, expect } from 'vitest'
import { decimal, previewTrades, suggestColumns } from '../src/brokerParser'
import { emptyInvest, type Instrument } from '../src/invest'
test('CSV titoli, celle italiane, valuta, date e doppioni', () => {
  const i: Instrument = {
    id: 'a',
    ticker: 'SWDA',
    name: 'Azionario',
    isin: 'IE00B4L5Y983',
    market: 'XMIL',
    assetClass: 'Azionario',
    region: 'Mondo',
    provider: 'manual',
    symbol: '',
  }
  const input = {
    Data: '29/02/2024',
    Ticker: 'SWDA',
    Operazione: 'Vendita',
    Quantità: '-1,2',
    Prezzo: '1.223,2415',
    Commissioni: '-1,50',
    Divisa: 'EUR',
  }
  const rows = previewTrades(
    { ...emptyInvest(), instruments: [i] },
    'broker',
    [input, input, { ...input, Data: '29/02/2023' }, { ...input, Divisa: 'USD' }],
    suggestColumns(Object.keys(input)),
    '2020-01-01',
  )
  expect(rows[0].trade).toMatchObject({
    date: '2024-02-29',
    kind: 'sell',
    fees: 150,
    price: 1223.2415,
    quantity: 1.2,
  })
  expect(rows[0].reason).toBe('')
  expect(rows[1].duplicate).toBe(true)
  expect(rows[2].reason).toContain('Data')
  expect(rows[3].reason).toContain('divisa')
  expect(decimal('1,2.4')).toBeNaN()
})
