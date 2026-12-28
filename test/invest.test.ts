import { test, expect } from 'vitest'
import {
  book,
  cashMoves,
  cents,
  emptyInvest,
  liquidationEstimate,
  type Invest,
  type Trade,
} from '../src/invest'
import { validateInvest } from '../src/investSchema'
import { blank } from '../src/data'
import { entries, forecast, records } from '../src/model'
import { budgetSummary, wealthAt } from '../src/analytics'
import { closing, checkClosingUpdate } from '../src/closing'
import { schema, validate } from '../src/schema'

const start = '2024-01-31'
const accounts = [{ id: 'a', name: 'Directa', start, value: 100000 }]
const buy: Trade = {
  id: 't',
  portfolio: 'p',
  instrument: 's',
  date: start,
  kind: 'buy',
  quantity: 3,
  price: 102.5,
  fees: 150,
  tax: 0,
}

function sample(): Invest {
  return {
    ...emptyInvest(),
    portfolios: [
      { id: 'p', name: 'Directa', account: 'a' },
      { id: 'other', name: 'Altri', account: 'a' },
    ],
    instruments: [
      {
        id: 's',
        name: 'ETF',
        ticker: 'SWDA',
        market: 'XMIL',
        isin: 'IE00B4L5Y983',
        provider: 'manual',
        symbol: '',
        assetClass: 'Azioni',
        region: 'Mondo',
      },
    ],
    trades: [buy],
  }
}

test('la compravendita sposta il capitale, i costi vanno a budget e il dividendo è un’entrata', () => {
  const invest = sample()
  invest.trades.push(
    { ...buy, id: 'sale', kind: 'sell', date: '2024-02-01', quantity: 1, price: 110, tax: 100 },
    { ...buy, id: 'div', kind: 'dividend', date: '2024-02-02', quantity: 0, price: 10, fees: 0, tax: 260 },
  )
  const data = { ...blank(), accounts, invest }
  const january = forecast(data, '2024-01').rows.at(-1)!
  expect(january.total).toBe(69100)
  expect(wealthAt([], january, [], invest).net).toBe(99850)
  const february = forecast(data, '2024-02').rows.at(-1)!
  expect(february.total).toBe(80590)
  expect(wealthAt([], february, [], invest).net).toBe(101090)
  expect(closing(data, '2024-02')).toMatchObject({ net: 101090, spending: 510, income: 1000 })
  const budget = { id: 'b', category: '', month: '2024-02', value: 10000 }
  const entries = records(data, start, february.date)
  expect(budgetSummary(budget, [budget], entries, february.date)).toMatchObject({ spent: 510, reserved: 0 })
  expect(book(invest, february.date)[0]).toMatchObject({
    cost: 20500,
    quantity: 2,
    fees: 300,
    tax: 360,
    dividends: 1000,
    realized: 750,
  })
})

test('apertura senza addebito e prezzi storici con recupero del costo quando manca la quotazione', () => {
  const invest = sample()
  invest.trades = [{ ...buy, kind: 'opening', fees: 0 }]
  invest.quotes = [
    { instrument: 's', date: '2024-02-05', price: 105, source: 'manual' },
    { instrument: 's', date: '2024-02-02', price: 101, source: 'manual' },
  ]
  expect(cashMoves(invest)).toEqual([])
  expect(book(invest, '2024-01-30')).toEqual([])
  expect(book(invest, start)[0]).toMatchObject({ value: 30750, quoteDate: undefined })
  expect(book(invest, '2024-02-04')[0]).toMatchObject({ value: 30300, quoteDate: '2024-02-02' })
  expect(book(invest, '2024-02-05')[0]).toMatchObject({ value: 31500, quoteDate: '2024-02-05' })
})

test('precisione di quote, trasferimento a costo medio e vendita totale senza residui', () => {
  expect(cents(3, 1.005)).toBe(302)
  const invest = sample()
  const t = { ...buy, quantity: 0.1, price: 100, fees: 0 }
  invest.trades = [
    t,
    { ...t, id: 'more', quantity: 0.2, price: 115 },
    { ...t, id: 'split', kind: 'transfer', price: 0, to: 'other' },
    { ...t, id: 'exit', kind: 'sell', quantity: 0.2, price: 120 },
  ]
  expect(validateInvest(invest, accounts)).toBeUndefined()
  expect(cashMoves(invest)).toHaveLength(3)
  const [sold, acquired] = book(invest, start)
  expect(sold).toMatchObject({ quantity: 0, cost: 0, realized: 200 })
  expect(acquired).toMatchObject({ quantity: 0.1, cost: 1100, realized: 0 })
})

test('PAC del 31, esecuzione differita e rata saltata, senza doppio addebito', () => {
  const invest = sample()
  invest.plans.push({
    id: 'pac',
    portfolio: 'p',
    instrument: 's',
    start,
    amount: 30000,
    fees: 100,
    skip: ['2024-03-31'],
  })
  invest.trades = [{ ...buy, plan: 'pac', due: start, date: '2024-02-01' }]
  expect(validateInvest(invest, accounts)).toBeUndefined()
  const d = { ...blank(), accounts, invest }
  expect(forecast(d, '2024-01').rows.at(-1)!.total).toBe(100000)
  expect(forecast(d, '2024-02').rows.at(-1)!.total).toBe(39000)
  expect(forecast(d, '2024-02', '', true).rows.at(-1)!.total).toBe(69100)
  expect(forecast(d, '2024-03').rows.at(-1)!.total).toBe(39000)
  expect(book(invest, '2024-03-31')[0].quantity).toBe(3)
  invest.trades.push({ ...invest.trades[0], id: 'again' })
  expect(validateInvest(invest, accounts)).toMatch(/PAC/)
})

test('verifica cronologica anche per rettifiche, riferimenti, duplicati e limiti di precisione', () => {
  const invest = sample()
  const invalid = (change: Partial<Trade>) =>
    validateInvest({ ...invest, trades: [{ ...buy, ...change }] }, accounts)
  expect(invalid({ kind: 'sell' })).toMatch(/insufficienti/)
  expect(invalid({ kind: 'transfer', price: 0, to: 'p' })).toMatch(/trasferimento/)
  expect(invalid({ date: '2024-01-30' })).toBeTruthy()
  expect(invalid({ instrument: 'x' })).toBeTruthy()
  expect(invalid({ quantity: 0.0000001 })).toBeTruthy()
  expect(invalid({ price: 0 })).toBeTruthy()
  expect(invalid({ price: 1e9, quantity: 1e9 })).toBeTruthy()
  invest.trades.push({ ...buy })
  expect(validateInvest(invest, accounts)).toMatch(/duplicato/)
  invest.trades = [buy]
  const q = { instrument: 's', date: start, price: 100, source: 'test' }
  invest.quotes.push(q, q)
  expect(validateInvest(invest, accounts)).toMatch(/Quotazione/)
})

test('backup precedente, ripristino titoli e protezione di operazioni e quotazioni consolidate', () => {
  const old = { ...blank(), accounts }
  const invest = sample()
  const d = { ...old, invest }
  expect(schema.parse(old)).toEqual(old)
  const saved = { ...d, closings: [closing(d, '2024-01')] }
  const restored = schema.parse(JSON.parse(JSON.stringify(saved)))
  validate(restored)
  expect(restored).toEqual(saved)
  checkClosingUpdate(blank(), restored)
  const change = (date: string) => ({
    ...saved,
    invest: { ...invest, quotes: [{ instrument: 's', date, price: 105, source: 'test' }] },
  })
  expect(() => checkClosingUpdate(saved, change(start))).toThrow(/consolidato/)
  checkClosingUpdate(saved, change('2024-02-01'))
  expect(() => checkClosingUpdate(saved, { ...saved, invest: emptyInvest() })).toThrow(/consolidato/)
})

test('un unico saldo iniziale per posizione anche con operazioni dello stesso giorno', () => {
  const d = sample()
  const opening: Trade = { ...buy, id: 'initial', kind: 'opening', fees: 0 }
  d.trades.push(opening)
  expect(validateInvest(d, accounts)).toBeUndefined()
  expect(book(d, start)[0].quantity).toBe(6)
  d.trades.push({ ...opening, id: 'again' })
  expect(validateInvest(d, accounts)).toMatch(/iniziale/)
  d.trades = [buy, { ...opening, date: '2024-02-01' }]
  expect(validateInvest(d, accounts)).toMatch(/iniziale/)
})

test('anche una posizione venduta deve restare valorizzabile nello storico', () => {
  const d = sample()
  const large = { ...buy, quantity: 1e6, price: 1 }
  d.trades = [large, { ...large, id: 'exit', date: '2024-02-02', kind: 'sell' }]
  d.quotes.push({ instrument: 's', date: '2024-02-01', price: 1e9, source: 'test' })
  expect(validateInvest(d, accounts)).toMatch(/limite/)
})

test('un giroconto al broker sposta liquidità e solo la commissione incide sulla spesa', () => {
  const invest = sample()
  const data = schema.parse({
    ...blank(),
    invest,
    accounts: [
      { ...accounts[0], kind: 'broker', value: 50000 },
      { id: 'bank', name: 'Corrente', kind: 'current', start, value: 2000000 },
    ],
    moves: [
      {
        id: 'send',
        name: 'Versamento',
        start,
        kind: 'transfer',
        account: 'bank',
        to: 'a',
        category: '',
        value: -10000,
      },
    ],
  })
  validate(data)
  const row = forecast(data, '2024-01').rows.at(-1)!
  expect(row.balances).toMatchObject({ bank: 1990000, a: 29100 })
  expect(wealthAt([], row, [], data.invest).net).toBe(2049850)
  expect(closing(data, '2024-01').spending).toBe(150)
  const budget = { id: 'b', category: '', month: '2024-01', value: 5000 }
  expect(budgetSummary(budget, [budget], records(data, start, start), start)).toMatchObject({
    spent: 150,
    remaining: 4850,
  })
})

test('il regolamento differito preserva il patrimonio tra esecuzione e pagamento', () => {
  const invest = sample()
  invest.trades = [
    { ...buy, settlement: '2024-02-02' },
    { ...buy, id: 'sale', date: '2024-02-05', settlement: '2024-02-07', kind: 'sell', fees: 0 },
  ]
  const d = { ...blank(), accounts, invest }
  validate(schema.parse(d))
  const jan = forecast(d, '2024-01', '', true).rows.at(-1)!
  expect(jan).toMatchObject({ total: 100000, available: 69100 })
  const feb = forecast(d, '2024-02', '', true).rows
  expect(feb[1].total).toBe(69100)
  expect(feb[4].receivable).toBe(30750)
  expect(feb[6].total).toBe(99850)
  for (const r of [jan, feb[1], feb[4], feb[6]]) expect(wealthAt([], r, [], invest).net).toBe(99850)
})

test('la sede di quotazione cambia solo la valorizzazione dalla data della chiusura', () => {
  const invest = sample()
  const data = { ...blank(), accounts, invest }
  const before = records(data, start, '2024-02-29')
  const cash = forecast(data, '2024-02').rows
  const budget = { id: 'b', category: '', month: '2024-01', value: 10000 }
  Object.assign(invest.instruments[0], { provider: 'eodhd', quoteMarket: 'XAMS', symbol: 'IWDA.AS' })
  invest.quotes.push({
    instrument: 's',
    date: '2024-02-29',
    price: 110,
    source: 'EODHD · IWDA.AS · Amsterdam (XAMS)',
  })
  const after = records(data, start, '2024-02-29')
  expect(after).toEqual(before)
  expect(budgetSummary(budget, [budget], after, '2024-02-29').spent).toBe(150)
  expect(forecast(data, '2024-02').rows).toEqual(cash)
  expect(wealthAt([], cash.at(-2)!, [], invest).net).toBe(99850)
  expect(wealthAt([], cash.at(-1)!, [], invest).net).toBe(102100)
})

test('la vendita simulata considera il costo residuo senza ripetere le imposte già pagate', () => {
  const invest = sample()
  invest.trades.push({
    ...buy,
    id: 'exit',
    date: '2024-02-29',
    kind: 'sell',
    quantity: 1,
    price: 110,
    fees: 0,
    tax: 195,
  })
  invest.quotes = [{ instrument: 's', date: '2024-02-28', price: 120, source: 'manual' }]
  const data = { ...blank(), accounts, invest }
  const row = forecast(data, '2024-02').rows.at(-1)!
  const positions = book(invest, row.date)
  const { net } = wealthAt([], row, [], invest)
  expect(row.total).toBe(79905)
  expect(net).toBe(103905)
  expect(liquidationEstimate(positions, invest.instruments, net)).toMatchObject({
    gains: 3500,
    tax: 910,
    afterTax: 102995,
  })
  const original = { ...data, closings: [closing(data, '2024-02')] }
  const edited = schema.parse(JSON.parse(JSON.stringify(original)))
  edited.invest!.instruments[0].gainTaxRate = 12.5
  validate(edited)
  checkClosingUpdate(original, edited)
  const restored = schema.parse(JSON.parse(JSON.stringify(edited)))
  expect(liquidationEstimate(positions, restored.invest!.instruments, net)).toMatchObject({
    gains: 3500,
    tax: 438,
    afterTax: 103467,
  })
  const history = records(restored, start, row.date)
  expect(history).toEqual(records(data, start, row.date))
  const budget = { id: 'b', category: '', month: '2024-02', value: 10000 }
  expect(budgetSummary(budget, [budget], history, row.date)).toMatchObject({ spent: 195, reserved: 0 })
  expect(forecast(restored, '2024-03').rows[0].total).toBe(row.total)
  expect(closing(restored, '2024-02')).toEqual(original.closings[0])
})

test('aliquote per strumento, minusvalenze, quotazioni mancanti e chiusura della posizione', () => {
  const invest = sample()
  invest.instruments.push({ ...invest.instruments[0], id: 'otherFund', market: 'XAMS', gainTaxRate: 0 })
  invest.trades = [
    { ...buy, kind: 'opening', fees: 0, price: 100 },
    { ...buy, id: 'otherTrade', portfolio: 'other', quantity: 1, price: 150 },
    { ...buy, id: 'taxFree', instrument: 'otherFund', quantity: 1, price: 100 },
    { ...buy, id: 'sold', date: '2024-02-02', kind: 'sell', price: 110 },
  ]
  invest.quotes = [
    { instrument: 's', date: start, price: 120, source: 'manual' },
    { instrument: 'otherFund', date: '2024-02-01', price: 140, source: 'manual' },
  ]
  expect(validateInvest(invest, accounts)).toBeUndefined()
  const estimate = (date: string) => liquidationEstimate(book(invest, date), invest.instruments, 100000)
  expect(estimate(start)).toMatchObject({ gains: 6000, tax: 1560, missing: 1, afterTax: undefined })
  expect(estimate('2024-02-01')).toMatchObject({
    gains: 10000,
    tax: 1560,
    missing: 0,
    afterTax: 98440,
    lines: [{ tax: 1560 }, { gain: 0, tax: 0 }, { gain: 4000, tax: 0 }],
  })
  expect(estimate('2024-02-02')).toMatchObject({ gains: 4000, tax: 0, afterTax: 100000 })
  expect(estimate('2024-02-02').lines).toHaveLength(2)
})

test('l’aliquota accetta da zero a cento con due decimali anche nel backup', () => {
  const invest = sample()
  const accepted = (rate: number) => {
    invest.instruments[0].gainTaxRate = rate
    return schema.safeParse({ ...blank(), accounts, invest }).success
  }
  for (const rate of [0, 12.5, 26.01, 100]) expect(accepted(rate)).toBe(true)
  for (const rate of [-1, 100.01, 12.345]) expect(accepted(rate)).toBe(false)
})

test('bollo del portafoglio sul valore quotato, liquidità e spesa riconciliate una volta', () => {
  const invest = sample()
  const date = '2024-12-31'
  invest.portfolios[0].duty = { start: '2024-01-01', rate: 0.2, interval: 12 }
  invest.trades = ['p', 'other'].map((portfolio) => ({
    ...buy,
    id: portfolio + '-open',
    portfolio,
    kind: 'opening',
    quantity: 500,
    price: 80,
    fees: 0,
  }))
  invest.quotes = [{ date, instrument: 's', price: 100, source: 'manual' }]
  const data = schema.parse({
    ...blank(),
    accounts: [{ ...accounts[0], start: '2024-01-01', kind: 'broker', value: 50000 }],
    invest,
  })
  validate(data)
  const row = forecast(data, '2024-12').rows.at(-1)!
  expect(row.free?.a).toBe(40000)
  expect(row.events[0].yieldEvent).toMatchObject({
    sum: -10000,
    stampParts: [{ basis: 5000000, days: 366, yearDays: 366 }],
  })
  expect(wealthAt([], row, [], invest).net).toBe(10040000)
  const budget = { id: 'b', month: '2024-12', category: 'Imposte', value: 20000 }
  expect(budgetSummary(budget, [budget], entries(data, date, date), start)).toMatchObject({
    reserved: 10000,
    spent: 0,
  })
  data.moves.push({
    id: 'm',
    name: 'Bollo',
    start: date,
    account: 'a',
    category: 'Imposte',
    value: -9999,
    yieldKey: row.events[0].yieldEvent!.key,
  })
  const paid = { ...data }
  validate(paid)
  expect(entries(paid, date, date)).toHaveLength(1)
  expect(closing(paid, '2024-12')).toMatchObject({ spending: 9999, net: 10040001 })
  expect(forecast(paid, '2024-12').rows.at(-1)!.total).toBe(40001)
  const closed = { ...paid, closings: [closing(paid, '2024-12')] }
  const changed = structuredClone(closed)
  delete changed.invest!.portfolios[0].duty
  expect(() => checkClosingUpdate(closed, changed)).toThrow(/consolidato/)
})

test('primo trimestre parziale al costo e liquidità insufficiente', () => {
  const invest = sample()
  invest.portfolios[0].duty = { start: '2024-02-29', interval: 3, rate: 0.2 }
  invest.trades = [{ ...buy, kind: 'opening', quantity: 500, price: 100, fees: 0 }]
  const data = { ...blank(), accounts: [{ ...accounts[0], value: 100 }], invest }
  const row = forecast(data, '2024-03').rows.at(-1)!
  expect(row.events[0].yieldEvent).toMatchObject({ sum: -874, stampParts: [{ days: 32, atCost: true }] })
  expect(row.free?.a).toBe(-774)
})

test('il primo bollo titoli può precedere il monitoraggio senza retrodatare il conto', () => {
  const start = '2026-12-28'
  const invest = sample()
  invest.trades = [{ ...buy, date: start, kind: 'opening', quantity: 500, price: 100, fees: 0 }]
  invest.portfolios[0].duty = { start, interval: 12, rate: 0.2 }
  const old = schema.parse({
    ...blank(),
    accounts: [{ ...accounts[0], start, kind: 'broker', value: 50000 }],
    invest,
  })
  const original = forecast(old, '2026-12').rows.at(-1)!.events[0].yieldEvent!
  expect(original).toMatchObject({ sum: -110, stampParts: [{ days: 4 }] })
  invest.portfolios[0].duty.firstPeriodStart = '2026-01-01'
  const data = schema.parse({ ...old, invest })
  validate(data)
  const rows = forecast(data, '2026-12').rows
  expect(rows[26].total).toBe(0)
  expect(rows[27].total).toBe(50000)
  const last = rows[30]
  expect(last.events[0].yieldEvent).toMatchObject({
    key: original.key,
    sum: -10000,
    stampParts: [{ days: 365, basis: 5000000, from: '2026-01-01' }],
  })
  expect(last.free?.a).toBe(40000)
  expect(wealthAt([], last, [], invest).net).toBe(5040000)
  expect(records(data, '2026-01-01', last.date)).toEqual([])
  const budget = { id: 'b', month: '2026-12', value: 20000, category: 'Imposte' }
  expect(budgetSummary(budget, [budget], entries(data, '2026-01-01', last.date), start)).toMatchObject({
    spent: 0,
    reserved: 10000,
  })
  expect(forecast(data, '2027-12').rows.at(-1)!.events[0].yieldEvent).toMatchObject({
    sum: -10000,
    stampParts: [{ from: '2027-01-01', days: 365 }],
  })
})

test('limita il primo bollo al trimestre di decorrenza e protegge le chiusure', () => {
  const invest = sample()
  const duty = { start: '2024-02-29', interval: 3 as const, rate: 0.2, firstPeriodStart: '2024-01-01' }
  invest.portfolios[0].duty = duty
  invest.trades = [{ ...buy, kind: 'opening', quantity: 500, price: 100, fees: 0 }]
  const data = { ...blank(), accounts, invest }
  validate(data)
  expect(forecast(data, '2024-03').rows.at(-1)!.events[0].yieldEvent).toMatchObject({
    stampParts: [{ days: 91, yearDays: 366 }],
  })
  expect(forecast(data, '2024-06').rows.at(-1)!.events[0].yieldEvent).toMatchObject({
    stampParts: [{ days: 91, from: '2024-04-01' }],
  })
  const closed = { ...data, closings: [closing(data, '2024-03')] }
  const changed = structuredClone(closed)
  changed.invest.portfolios[0].duty!.firstPeriodStart = '2024-02-01'
  expect(() => checkClosingUpdate(closed, changed)).toThrow(/consolidato/)
  for (const date of ['2023-12-31', '2024-03-01']) {
    changed.invest.portfolios[0].duty!.firstPeriodStart = date
    expect(() => validate(changed)).toThrow(/primo periodo/)
  }
})
