import { calendarPeriodStart } from './duty.js'
import { z } from 'zod'
import { book, gross, scale, units, type Invest, type Plan } from './invest.js'
import { onDay } from './ledger.js'
import type { Account } from './types.js'

const id = z.string().regex(/^[\w-]{1,100}$/)
const name = z.string().trim().min(1).max(500)
const date = z.iso.date().refine((d) => d >= '1900' && d < '2200')
const money = z.int().min(0).max(1e13)
const decimal = z
  .number()
  .min(0)
  .max(1e9)
  .refine((v) => units(v) / scale === v)
export const code = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{1,40}$/)
export const isin = z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/)
const holding = { id, portfolio: id, instrument: id }

export const investSchema = z.object({
  portfolios: z.array(
    z.object({
      id,
      name,
      account: id,
      duty: z
        .object({
          start: date,
          firstPeriodStart: date.optional(),
          rate: z.number().positive().max(100),
          interval: z.literal([3, 6, 12]),
        })
        .optional(),
    }),
  ),
  instruments: z.array(
    z.object({
      id,
      name,
      isin,
      quoteMarket: code.optional(),
      ticker: code,
      market: code,
      assetClass: name,
      region: name,
      provider: z.enum(['manual', 'twelve', 'eodhd']),
      symbol: z.union([code, z.literal('')]),
      gainTaxRate: z
        .number()
        .min(0)
        .max(100)
        .refine((v) => Math.round(v * 100) / 100 === v)
        .optional(),
      ter: z.number().min(0).max(100).optional(),
      distribution: z.enum(['acc', 'dist']).optional(),
    }),
  ),
  trades: z.array(
    z.object({
      ...holding,
      date,
      settlement: date.optional(),
      kind: z.enum(['opening', 'buy', 'sell', 'dividend', 'transfer']),
      quantity: decimal,
      price: decimal,
      fees: money,
      tax: money,
      to: id.optional(),
      plan: id.optional(),
      due: date.optional(),
    }),
  ),
  plans: z.array(
    z.object({
      ...holding,
      start: date,
      end: date.optional(),
      amount: money.positive(),
      fees: money,
      skip: z.array(date).optional(),
    }),
  ),
  quotes: z.array(z.object({ instrument: id, date, price: decimal.positive(), source: name })),
})

function scheduled(plan: Plan, due: string) {
  return (
    due >= plan.start &&
    (!plan.end || plan.end >= due) &&
    due === onDay(due.slice(0, 7), Number(plan.start.slice(-2)))
  )
}

export function validateInvest(invest: Invest, accounts: Account[]): string | undefined {
  const valid = investSchema.safeParse(invest)
  if (!valid.success)
    return 'Controlla strumenti, date, importi e precisione di prezzi e quote (massimo 6 decimali)'
  const { portfolios, instruments, plans, trades, quotes } = valid.data
  const ids = new Set<string>()
  for (const { id } of [...portfolios, ...instruments, ...plans, ...trades]) {
    if (ids.has(id)) return 'Identificatore duplicato negli investimenti'
    ids.add(id)
  }
  const banks = new Map(accounts.map((a) => [a.id, a.start]))
  const starts = new Map<string, string>()
  for (const p of portfolios) {
    const start = banks.get(p.account)
    if (!start) return 'Il conto di liquidità del portafoglio non esiste'
    if (p.duty && p.duty.start < start) return 'La decorrenza del bollo precede il saldo iniziale del conto'
    if (p.duty?.firstPeriodStart) {
      const { firstPeriodStart, start, interval } = p.duty
      if (firstPeriodStart < calendarPeriodStart(start, interval) || firstPeriodStart > start)
        return 'L’inizio del primo periodo di bollo deve essere compreso tra l’inizio del periodo e la decorrenza.'
    }
    starts.set(p.id, start)
  }
  const listed = new Set<string>()
  const securities = new Set<string>()
  for (const i of instruments) {
    const key = i.isin + ':' + i.market.toUpperCase()
    if (listed.has(key)) return 'Strumento già presente su questo mercato'
    if (i.provider !== 'manual' && !i.symbol) return 'Indica il simbolo del fornitore delle quotazioni'
    listed.add(key)
    securities.add(i.id)
  }
  const seen = new Set<string>()
  for (const q of quotes) {
    const key = q.instrument + ':' + q.date
    if (!securities.has(q.instrument)) return 'La quotazione fa riferimento a uno strumento mancante'
    if (seen.has(key)) return 'Quotazione già presente per questa data'
    seen.add(key)
  }
  const active = (portfolio: string, date: string) => starts.has(portfolio) && starts.get(portfolio)! <= date
  const plansById = new Map(plans.map((p) => [p.id, p]))
  const exceptions = new Set<string>()
  for (const p of plans) {
    if (!active(p.portfolio, p.start) || !securities.has(p.instrument) || (p.end && p.end < p.start))
      return 'Verifica il portafoglio, lo strumento e le date del PAC'
    if (p.amount + p.fees > 1e13) return 'Importo del PAC oltre il limite consentito'
    for (const d of p.skip ?? []) {
      const key = p.id + ':' + d
      if (!scheduled(p, d) || exceptions.has(key)) return 'Verifica le rate saltate del PAC'
      exceptions.add(key)
    }
  }

  for (const t of trades) {
    if (t.settlement && (t.settlement < t.date || t.kind === 'opening'))
      return 'La data di regolamento non può precedere l’esecuzione.'
    if (!active(t.portfolio, t.date) || !securities.has(t.instrument))
      return 'Verifica portafoglio, strumento e data iniziale del conto'
    if (t.kind === 'dividend' ? t.quantity !== 0 : t.quantity === 0) return 'Verifica la quantità di quote'
    if (t.kind === 'transfer') {
      if (!t.to || t.to === t.portfolio || !active(t.to, t.date) || t.price !== 0)
        return 'Verifica data e destinazione del trasferimento di titoli'
    } else if (t.to || gross(t) < 1 || gross(t) > 1e13)
      return 'Indica un controvalore valido di almeno un centesimo'
    if (t.plan || t.due) {
      const plan = plansById.get(t.plan ?? '')
      const due = t.plan + ':' + t.due
      if (
        t.kind !== 'buy' ||
        !plan ||
        !t.due ||
        !scheduled(plan, t.due) ||
        plan.portfolio !== t.portfolio ||
        plan.instrument !== t.instrument ||
        exceptions.has(due)
      )
        return 'Rata del PAC non valida, già eseguita o saltata'
      exceptions.add(due)
    }
  }
  try {
    book(valid.data, '2199-12-31')
  } catch (error) {
    return error instanceof Error ? error.message : 'Verifica le operazioni di investimento'
  }
}
