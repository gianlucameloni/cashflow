import type { Move } from './types.js'

export type Portfolio = {
  id: string
  name: string
  account: string
  duty?: { start: string; firstPeriodStart?: string; rate: number; interval: 3 | 6 | 12 }
}
export type Instrument = {
  id: string
  name: string
  isin: string
  ticker: string
  market: string
  assetClass: string
  region: string
  provider: 'manual' | 'twelve' | 'eodhd'
  symbol: string
  quoteMarket?: string
  ter?: number
  gainTaxRate?: number
  distribution?: 'acc' | 'dist'
}
type Holding = { portfolio: string; instrument: string }
export type Trade = Holding & {
  settlement?: string
  id: string
  date: string
  kind: 'opening' | 'buy' | 'sell' | 'dividend' | 'transfer'
  quantity: number
  price: number
  fees: number
  tax: number
  to?: string
  plan?: string
  due?: string
}
export type Plan = Holding & {
  id: string
  start: string
  end?: string
  amount: number
  fees: number
  skip?: string[]
}
export type Quote = { instrument: string; date: string; price: number; source: string }
export type Invest = {
  portfolios: Portfolio[]
  instruments: Instrument[]
  trades: Trade[]
  plans: Plan[]
  quotes: Quote[]
}
export const emptyInvest = (): Invest => ({
  portfolios: [],
  instruments: [],
  trades: [],
  plans: [],
  quotes: [],
})

export type Position = Holding & {
  quantity: number
  cost: number
  value: number
  realized: number
  dividends: number
  fees: number
  tax: number
  price: number
  quoteDate?: string
}

// Persist unit prices in EUR and shares with up to six decimals. Only round
// the product to cents, so e.g. 3 × €1.005 settles at €3.02, not €3.03.
export const scale = 1_000_000
export const units = (value: number) => Math.round(value * scale)
const round = (n: bigint, d: bigint) => Number((n + d / 2n) / d)
export const cents = (quantity: number, price: number) =>
  round(BigInt(units(quantity)) * BigInt(units(price)), 10_000_000_000n)

export function gross(t: Trade) {
  if (t.kind === 'transfer') return 0
  return cents(t.kind === 'dividend' ? 1 : t.quantity, t.price)
}

// Accounting cost is the open principal. Expenses are shown separately in
// spending and performance. A transfer carries its share of the original cost.
export function book(invest: Invest, date: string): Position[] {
  const latest = new Map<string, Quote>()
  const maxPrices = new Map<string, number>()
  for (const q of invest.quotes) {
    if (q.date > date) continue
    if ((latest.get(q.instrument)?.date ?? '') < q.date) latest.set(q.instrument, q)
    maxPrices.set(q.instrument, Math.max(q.price, maxPrices.get(q.instrument) ?? 0))
  }
  const positions = new Map<string, Position>()
  function position(portfolio: string, instrument: string) {
    const key = portfolio + ':' + instrument
    let row = positions.get(key)
    if (!row) {
      row = {
        portfolio,
        instrument,
        quantity: 0,
        cost: 0,
        value: 0,
        realized: 0,
        dividends: 0,
        fees: 0,
        tax: 0,
        price: 0,
      }
      positions.set(key, row)
    }
    return row
  }
  function acquire(row: Position, quantity: number, cost: number) {
    const total = units(row.quantity) + units(quantity)
    // Check the full history, including positions since sold. Every past
    // quantity must remain safe to value, even at the highest recorded price.
    if (
      total > 1e15 ||
      row.cost + cost > 1e13 ||
      cents(total / scale, maxPrices.get(row.instrument) ?? 0) > 1e13
    )
      throw Error('Posizione oltre il limite consentito')
    row.quantity = total / scale
    row.cost += cost
  }
  // An opening is at the start of the day. Executions on the same day follow
  // ledger order. Neither a later purchase nor a later quote changes the past.
  const trades = invest.trades
    .filter((t) => t.date <= date)
    .sort(
      (a, b) => a.date.localeCompare(b.date) || Number(b.kind === 'opening') - Number(a.kind === 'opening'),
    )
  for (const t of trades) {
    if (t.kind === 'opening' && (positions.has(t.portfolio + ':' + t.instrument) || t.fees || t.tax))
      throw Error('La posizione iniziale deve precedere le operazioni e non può generare costi')
    const row = position(t.portfolio, t.instrument)
    row.fees += t.fees
    row.tax += t.tax
    if (t.kind === 'dividend') row.dividends += gross(t)
    else if (t.kind === 'opening' || t.kind === 'buy') acquire(row, t.quantity, gross(t))
    else {
      const owned = units(row.quantity)
      const removed = units(t.quantity)
      if (removed > owned || removed <= 0)
        throw Error('Quote insufficienti per l’operazione del ' + t.date.split('-').reverse().join('/'))
      const cost = round(BigInt(row.cost) * BigInt(removed), BigInt(owned))
      row.quantity = (owned - removed) / scale
      row.cost -= cost
      if (t.kind === 'sell') row.realized += gross(t) - cost
      else acquire(position(t.to!, t.instrument), t.quantity, cost)
    }
  }
  for (const row of positions.values()) {
    const q = latest.get(row.instrument)
    row.quoteDate = q?.date
    row.price = q?.price ?? (row.quantity ? row.cost / 100 / row.quantity : 0)
    row.value = q ? cents(row.quantity, q.price) : row.cost
  }
  return [...positions.values()]
}

export const defaultGainTaxRate = 26

// A sale simulation only. Never feed potential taxes into cashMoves or closed periods.
export function liquidationEstimate(positions: Position[], instruments: Instrument[], net: number) {
  const byId = new Map(instruments.map((i) => [i.id, i]))
  let gains = 0
  let tax = 0
  let missing = 0
  const lines = positions
    .filter((p) => p.quantity > 0)
    .map((position) => {
      const instrument = byId.get(position.instrument)!
      const rate = instrument.gainTaxRate ?? defaultGainTaxRate
      const base = { position, instrument, rate }
      if (!position.quoteDate) {
        missing++
        return { ...base, gain: undefined, tax: undefined }
      }
      const gain = Math.max(0, position.value - position.cost)
      const amount = round(BigInt(gain) * BigInt(Math.round(rate * 100)), 10_000n)
      gains += gain
      tax += amount
      return { ...base, gain, tax: amount }
    })
  return { lines, gains, tax, missing, afterTax: missing ? undefined : net - tax }
}

// Derive entries from the source operation on each projection. Never persist
// them alongside it, otherwise a restore or correction could post cash twice.
export function cashMoves(invest: Invest): Move[] {
  const moves: Move[] = []
  const accounts = new Map(invest.portfolios.map((p) => [p.id, p.account]))
  const tickers = new Map(invest.instruments.map((i) => [i.id, i.ticker]))
  const executions = new Map<string, string[]>()
  for (const t of invest.trades) {
    if (t.plan && t.due) {
      if (!executions.has(t.plan)) executions.set(t.plan, [])
      executions.get(t.plan)!.push(t.due)
    }
    const add = (label: string, category: string, kind: Move['kind'], value: number, suffix: string) => {
      if (!value) return
      moves.push({
        id: 'invest:' + suffix + ':' + t.id,
        investId: t.id,
        account: accounts.get(t.portfolio)!,
        start: t.date,
        posting: t.settlement ? { date: t.settlement } : undefined,
        name: label + ' · ' + tickers.get(t.instrument),
        status: 'confirmed',
        category,
        kind,
        value,
      })
    }
    if (t.kind === 'buy') add('Acquisto', 'Investimenti', 'adjustment', -gross(t), t.kind)
    if (t.kind === 'sell') add('Vendita', 'Investimenti', 'adjustment', gross(t), t.kind)
    if (t.kind === 'dividend') add('Dividendo', 'Dividendi', 'income', gross(t), t.kind)
    add('Commissioni', 'Commissioni', 'expense', -t.fees, 'fees')
    add('Imposte', 'Imposte', 'expense', -t.tax, 'tax')
  }
  for (const p of invest.plans) {
    moves.push({
      id: 'invest:plan:' + p.id,
      investId: p.id,
      account: accounts.get(p.portfolio)!,
      start: p.start,
      end: p.end,
      name: 'PAC · ' + tickers.get(p.instrument),
      value: -(p.amount + p.fees),
      category: 'Investimenti',
      kind: 'adjustment',
      frequency: 'monthly',
      status: 'planned',
      estimated: true,
      skip: [...(p.skip ?? []), ...(executions.get(p.id) ?? [])],
    })
  }
  return moves
}
