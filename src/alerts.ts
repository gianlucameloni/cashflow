import { liquidityWarnings } from './liquidity.js'
import {
  budgetSummary,
  income,
  offsetDays,
  periodRange,
  spend,
  splitEntries,
  sum,
  within,
  type Range,
} from './analytics.js'
import { book, cashMoves } from './invest.js'
import { ruleFor, afterDays } from './posting.js'
import { pendingEntries, entries, forecast, local, occurrences, shift, today } from './model.js'
import type { Data, Row } from './types.js'

export const alertTitles = {
  pending: 'Operazione ancora in attesa',
  cash: 'Liquidità sotto soglia',
  shortfall: 'Liquidità insufficiente',
  card: 'Addebito carta',
  budget: 'Soglia di budget raggiunta',
  release: 'Svincolo di capitale',
  renew: 'Rinnovo vincolo',
  rate: 'Fine delle condizioni sul conto',
  plan: 'Rata PAC da confermare',
  price: 'Quotazione da aggiornare',
}
export type AlertKind = keyof typeof alertTitles
const severities = ['critical', 'warning', 'info'] as const
export type Severity = (typeof severities)[number]
const severityOf: Record<AlertKind, Severity> = {
  shortfall: 'critical',
  pending: 'warning',
  cash: 'warning',
  card: 'warning',
  budget: 'warning',
  release: 'info',
  renew: 'info',
  rate: 'info',
  plan: 'info',
  price: 'info',
}
export type Alert = {
  kind: AlertKind
  severity: Severity
  title?: string
  date: string
  label: string
  action: string
  page: string
  detail?: string
  amount?: number
  account?: string
  threshold?: number
  noPrice?: boolean
}
export type Summary = Range & { income: number; spending: number; count: number }
export type Center = { alerts: Alert[]; week: Summary; month: Summary }
export type ChannelStatus = {
  enabled: boolean
  amounts: boolean
  channels: { name: string; state: 'pending' | 'sent' | 'failed' | 'idle' | 'invalid'; date?: string }[]
}

export function notificationCenter(data: Data, day = today()): Center {
  const alerts: Alert[] = []
  const push = (a: Omit<Alert, 'severity'> & { severity?: Severity }) =>
    alerts.push({ severity: severityOf[a.kind], ...a })
  const month = day.slice(0, 7)
  const rows: Row[] = []
  const horizon = offsetDays(day, 29)
  for (let m = month; m <= horizon.slice(0, 7); m = shift(m, 1)) {
    rows.push(...forecast(data, m).rows.filter((r) => r.date >= day && r.date <= horizon))
  }
  for (const { item, date } of pendingEntries(data, day)) {
    const days = ruleFor(data, item.account).remind
    if (days && afterDays(date, days) <= day)
      push({
        kind: 'pending',
        date,
        label: item.name,
        amount: item.value,
        action: 'Vedi in attesa',
        page: 'moves',
      })
  }
  const bank = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? ''
  for (const a of data.accounts) {
    for (const warning of liquidityWarnings(a, rows)) {
      push(
        warning.shortfall
          ? {
              kind: 'shortfall',
              date: warning.date,
              label: a.name,
              amount: -warning.free,
              detail: warning.detail,
              action: 'Vedi conto',
              page: 'accounts',
              account: a.id,
            }
          : {
              kind: 'cash',
              date: warning.date,
              label: a.name,
              action: 'Previsioni',
              page: 'forecast',
              amount: warning.free,
              threshold: a.min ?? 0,
            },
      )
    }
  }
  for (const r of rows) {
    if (r.date > offsetDays(day, 7)) break
    for (const { bill, yieldEvent: e } of r.events) {
      if (bill && bill.sum < 0 && r.date <= offsetDays(day, 3) && !data.payments[bill.id]?.paid) {
        push({
          kind: 'card',
          date: r.date,
          label: bill.card.name + ' · ' + bank(bill.card.account),
          amount: bill.sum,
          action: 'Carte di credito',
          page: 'cards',
        })
      }
      if (e && (e.kind === 'release' || e.kind === 'renew')) {
        push({
          kind: e.kind,
          date: r.date,
          label: (e.arrival === r.date ? 'Accredito capitale' : e.name) + ' · ' + bank(e.account),
          amount: e.sum,
          action: 'Scadenziario',
          page: 'maturities',
        })
      }
    }
  }
  const rates = data.rates ?? []
  for (const rate of rates) {
    if (
      rate.start > day ||
      rates.some((other) => other.account === rate.account && other.start > rate.start && other.start <= day)
    )
      continue
    const next = rates
      .filter((x) => x.account === rate.account && x.start > day)
      .map((x) => offsetDays(x.start, -1))
    if (rate.end) next.push(rate.end)
    const end = next.sort()[0]
    if (end && end >= day && end <= offsetDays(day, 15))
      push({
        kind: 'rate',
        date: end,
        label: bank(rate.account),
        action: 'Tassi e costi',
        page: 'rates',
      })
  }
  if (data.invest) {
    const closed = data.closings?.at(-1)?.month
    const start = closed ? shift(closed, 1) + '-01' : '1900-01-01'
    for (const move of cashMoves(data.invest)) {
      if (!move.frequency) continue
      const due = occurrences(move, start, day, 1)[0]
      if (due)
        push({
          kind: 'plan',
          date: due,
          label: move.name + ' · ' + bank(move.account),
          amount: move.value,
          action: 'Piani di accumulo',
          page: 'plans',
        })
    }
    const positions = new Map(
      book(data.invest, day)
        .filter((p) => p.quantity)
        .map((p) => [p.instrument, p]),
    )
    for (const stock of data.invest.instruments) {
      const p = positions.get(stock.id)
      if (!p || (p.quoteDate && p.quoteDate > offsetDays(day, -5))) continue
      push({
        kind: 'price',
        date: p.quoteDate ?? day,
        label: stock.ticker + ' · ' + stock.market,
        noPrice: !p.quoteDate,
        detail: p.quoteDate ? 'Ultimo prezzo' : 'Nessun prezzo disponibile',
        action: 'Quotazioni',
        page: 'quotes',
      })
    }
  }
  // Budget estimates include reserved spending. Summaries contain confirmed activity only.
  const previous = periodRange(shift(month, -1))
  const sunday = offsetDays(day, -((local(day).getDay() + 6) % 7) - 1)
  const week = { from: offsetDays(sunday, -6), to: sunday }
  const current = data.budgets.filter((b) => day.startsWith(b.month))
  const from = [previous.from, week.from, ...data.budgets.map((b) => periodRange(b.month).from)].sort()[0]
  const to = [day, ...current.map((b) => periodRange(b.month).to)].sort().at(-1)!
  const items = splitEntries(entries(data, from, to))
  for (const budget of current) {
    const { spent, reserved, cap } = budgetSummary(budget, data.budgets, items, day)
    const amount = spent + reserved
    if (amount > 0 && amount >= (cap * (budget.threshold ?? 80)) / 100) {
      const detail = cap ? Math.round((amount * 100) / cap) + '% con impegni' : 'Oltre il limite'
      push({
        kind: 'budget',
        // Commitments can still be cancelled. Only actual spending is urgent.
        ...(spent > cap
          ? { severity: 'critical' as const, title: 'Budget superato' }
          : amount > cap
            ? { title: 'Supererai il budget' }
            : {}),
        date: day,
        label:
          (budget.category || 'Totale') +
          ' · ' +
          (budget.month.length === 4
            ? budget.month
            : local(budget.month + '-01').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })),
        detail,
        amount,
        action: 'Budget',
        page: 'budget',
      })
    }
  }
  function summarize(period: Range): Summary {
    const confirmed = within(items, period).filter((e) => e.item.status !== 'planned')
    return {
      ...period,
      income: sum(confirmed, income),
      spending: sum(confirmed, spend),
      count: confirmed.length,
    }
  }
  return {
    alerts: alerts.sort(
      (a, b) =>
        severities.indexOf(a.severity) - severities.indexOf(b.severity) || a.date.localeCompare(b.date),
    ),
    week: summarize(week),
    month: summarize(previous),
  }
}
