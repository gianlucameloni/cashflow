import { billing } from './ledger.js'
import { bookingDate } from './posting.js'
import { fundSchema, validateFunds } from './funds.js'
import { investSchema, validateInvest } from './investSchema.js'
import { yieldFields, validateYields } from './yieldSchema.js'
import { z } from 'zod'
import type { Data } from './types.js'
z.config({ jitless: true })
const name = z.string().trim().min(1).max(500),
  text = z.string().max(4000),
  id = z.string().regex(/^[\w-]{1,100}$/)
const date = z.iso.date().refine((d) => d >= '1900' && d < '2200')
const day = z.int().min(1).max(31),
  value = z.int().min(-1e13).max(1e13),
  positive = value.nonnegative()
const color = z.string().regex(/^#[0-9a-f]{6}$/i),
  opt = text.optional(),
  flag = z.boolean().optional()
const stamp = z.object({ threshold: positive, amount: positive.min(1) }).optional()
const base = { id, name, start: date, color: color.optional(), archived: flag }
const delay = z.int().min(0).max(365)
const initial = z.enum(['pending', 'confirmed'])
const bookingRule = z.object({
  outgoing: initial,
  incoming: initial,
  days: delay.optional(),
  weekdays: flag,
  remind: delay.optional(),
  byBooking: flag,
})
export const schema = z.object({
  booking: z
    .object({
      defaults: bookingRule,
      instruments: z.record(id, bookingRule),
      preferred: id.optional(),
      sources: z
        .object({
          expense: id.optional(),
          income: id.optional(),
          from: id.optional(),
          to: id.optional(),
        })
        .optional(),
      suggest: flag,
    })
    .optional(),
  ...yieldFields,
  funds: z.array(fundSchema).optional(),
  reconciliations: z.array(z.object({ account: id, date, value })).optional(),
  invest: investSchema.optional(),
  baselineDate: date.optional(),
  closings: z
    .array(
      z.object({
        month: z.string().regex(/^(19|20|21)\d{2}-(0[1-9]|1[012])$/),
        balances: z.array(z.object({ id, name, value: z.int() })),
        cardDebt: z.int(),
        locked: z.int(),
        accrued: z.int(),
        income: z.int(),
        spending: z.int(),
        net: z.int(),
      }),
    )
    .optional(),
  accounts: z.array(
    z.object({
      ...base,
      value,
      bank: opt,
      allowRates: z.boolean().optional(),
      allowLocks: z.boolean().optional(),
      iban: opt,
      min: value.optional(),
      kind: z.enum(['cash', 'current', 'deposit', 'broker']).optional(),
    }),
  ),
  cards: z.array(
    z.object({
      ...base,
      account: id,
      close: day,
      pay: day,
      limit: positive,
      stamp,
      last4: opt,
      circuit: opt,
      openingDebt: positive.optional(),
      openingDue: date.optional(),
      openingInCycle: flag,
      changes: z
        .array(z.object({ start: date, account: id, close: day, pay: day, limit: positive, stamp }))
        .optional(),
    }),
  ),
  moves: z.array(
    z.object({
      id,
      name,
      start: date,
      account: id,
      value,
      category: text,
      merchant: opt,
      tags: z.array(text).optional(),
      notes: opt,
      to: id.optional(),
      kind: z.enum(['income', 'expense', 'refund', 'transfer', 'adjustment']).optional(),
      statementDuty: flag,
      nextBudgetMonth: flag,
      cost: z.enum(['fixed', 'variable', 'optional']).optional(),
      status: z.enum(['planned', 'confirmed', 'cancelled', 'pending']).optional(),
      posting: z
        .object({
          date: date.optional(),
          days: delay.optional(),
          weekdays: flag,
          arrival: date.optional(),
          origin: z.enum(['manual', 'bank']).optional(),
          byBooking: flag,
        })
        .optional(),
      frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional(),
      anchorDay: day.optional(),
      interval: z.int().min(1).max(999).optional(),
      end: date.optional(),
      skip: z.array(date).optional(),
      paused: flag,
      pausedFrom: date.optional(),
      estimated: flag,
      splits: z.array(z.object({ category: name, value, asset: id.optional() })).optional(),
      batch: opt,
      yieldKey: name.optional(),
      valueDate: date.optional(),
    }),
  ),
  categories: z.array(z.object({ name, color, icon: text })),
  rules: z.array(z.object({ match: name, category: name, merchant: opt })),
  payments: z.record(z.string(), z.object({ date, paid: z.boolean() })),
  budgets: z.array(
    z.object({
      id,
      month: z.string().regex(/^\d{4}(-(0[1-9]|1[012]))?$/),
      category: text,
      value: positive,
      rollover: flag,
      threshold: z.number().nonnegative().optional(),
    }),
  ),
  goals: z.array(z.object({ id, name, target: positive, saved: positive, date })),
  assets: z.array(
    z.object({
      id,
      name,
      kind: name,
      debt: z.boolean(),
      history: z.array(z.object({ date, value: positive })).min(1),
    }),
  ),
  reports: z.array(z.object({ name, filters: z.record(z.string(), text) })),
  ledgerFilters: z.array(z.object({ name, filters: z.record(z.string(), text) })).optional(),
})
export function validate(data: Data) {
  const ids = new Set<string>()
  for (const item of [
    ...data.accounts,
    ...data.cards,
    ...data.moves,
    ...data.assets,
    ...data.budgets,
    ...data.goals,
    ...(data.funds ?? []),
    ...(data.rates ?? []),
    ...(data.duties ?? []),
    ...(data.locks ?? []),
  ]) {
    if (ids.has(item.id)) throw Error('Identificatore duplicato')
    ids.add(item.id)
  }
  if (data.invest) {
    const problem = validateInvest(data.invest, data.accounts)
    if (problem) throw Error(problem)
  }
  validateYields(data)
  validateFunds(data)
  const banks = new Map(data.accounts.map((a) => [a.id, a]))
  const reconciled = new Set<string>()
  for (const r of data.reconciliations ?? []) {
    const key = r.account + ':' + r.date
    if (reconciled.has(key) || !banks.has(r.account) || banks.get(r.account)!.start > r.date)
      throw Error('Verifica conto e data di riconciliazione')
    reconciled.add(key)
  }
  const cards = new Map(data.cards.map((a) => [a.id, a]))
  for (const c of data.cards) {
    if (!banks.has(c.account) || banks.get(c.account)!.start > c.start)
      throw Error('Verifica il conto di addebito e la sua data iniziale')
    if (c.openingDebt ? !c.openingDue || c.openingDue < c.start : !!c.openingDue)
      throw Error('Verifica il debito iniziale e la data di addebito della carta')
    if (c.openingInCycle && (!c.openingDebt || !c.openingDue || c.openingDue < billing(c, c.start).close))
      throw Error('Il debito di un estratto aperto va addebitato dalla chiusura in poi.')
    let previous = c.start
    for (const change of c.changes ?? []) {
      if (
        change.start <= previous ||
        !banks.has(change.account) ||
        banks.get(change.account)!.start > change.start
      )
        throw Error('Verifica le date delle condizioni e il conto di addebito della carta')
      previous = change.start
    }
  }
  for (const [key, payment] of Object.entries(data.payments)) {
    const [card, close] = key.split(':')
    if (!cards.has(card) || !date.safeParse(close).success || payment.date < close)
      throw Error('Verifica la data del pagamento e la carta')
  }
  for (const m of data.moves) {
    const p = m.posting
    if (
      p &&
      ((p.date && (m.frequency || p.date < m.start || p.days !== undefined)) ||
        (p.arrival && (!m.to || m.frequency || p.arrival < (bookingDate(m, m.start) ?? m.start))) ||
        (p.days !== undefined && m.status !== 'pending'))
    )
      throw Error('Verifica le date di contabilizzazione e accredito di «' + m.name + '»')
    if (m.yieldKey && (m.status === 'pending' || p?.date))
      throw Error('Gestisci la liquidazione nella sezione Rendimenti.')
    const source = banks.get(m.account) ?? cards.get(m.account)
    if (!source || source.start > m.start || (m.end && m.end < m.start))
      throw Error('Verifica le date e lo strumento del movimento «' + m.name + '»')
    if (
      !m.value ||
      (m.kind === 'expense' && m.value > 0) ||
      (['income', 'refund'].includes(m.kind ?? '') && m.value < 0)
    )
      throw Error('Importo non valido per «' + m.name + '»')
    if (m.nextBudgetMonth && (m.kind !== 'income' || m.to || m.value <= 0))
      throw Error('Solo le entrate possono essere destinate al budget del mese successivo.')
    if (m.to || m.kind === 'transfer') {
      const target = banks.get(m.to ?? '')
      if (
        !target ||
        target.start > m.start ||
        target.id === m.account ||
        !banks.has(m.account) ||
        m.value >= 0 ||
        m.splits?.length
      )
        throw Error('Giroconto non valido')
    }
    if (m.splits?.some((s) => s.asset && !data.assets.some((a) => a.id === s.asset)))
      throw Error('La voce patrimoniale è ancora collegata a un movimento')
    if (m.splits?.length && m.splits.reduce((s, p) => s + p.value, 0) !== m.value)
      throw Error('Il totale delle quote non coincide')
  }
}
