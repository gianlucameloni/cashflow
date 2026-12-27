import { z } from 'zod'
import type { Data, Entry } from './types.js'
import { onDay, shift, records } from './ledger.js'

const id = z.string().regex(/^[\w-]{1,100}$/)
const date = z.iso.date().refine((d) => d >= '1900' && d < '2200')
const amount = z.int().min(0).max(1e13)
const name = z.string().trim().min(1).max(500)
export const fundSchema = z.object({
  id,
  account: id,
  name,
  start: date,
  target: amount.positive(),
  initial: amount,
  deadline: date.optional(),
  monthly: z.object({ amount: amount.positive(), start: date, end: date.optional() }).optional(),
  changes: z.array(
    z.object({
      date,
      value: z
        .int()
        .min(-1e13)
        .max(1e13)
        .refine((n) => n !== 0),
      move: id.optional(),
      note: z.string().trim().max(500).optional(),
    }),
  ),
})
export type Fund = z.infer<typeof fundSchema>
export type FundChange = Fund['changes'][number]

// A fund only earmarks money already in an account. Its events never enter
// the cash ledger. The only spending is the original linked occurrence.
export function fundHistory(f: Fund, through: string) {
  type Line = FundChange & { kind: 'initial' | 'monthly' | 'manual'; index?: number }
  if (f.start > through) return []
  const lines: Line[] = [{ date: f.start, value: f.initial, kind: 'initial' }]
  if (f.monthly) {
    const { amount, start, end } = f.monthly
    const until = end && end < through ? end : through
    for (let month = start.slice(0, 7); month <= until.slice(0, 7); month = shift(month, 1)) {
      const date = onDay(month, +start.slice(-2))
      if (date <= until) lines.push({ date, value: amount, kind: 'monthly' })
    }
  }
  f.changes.forEach((c, index) => {
    if (c.date <= through) lines.push({ ...c, index, kind: 'manual' })
  })
  lines.sort((a, b) => a.date.localeCompare(b.date))
  let balance = 0
  return lines.flatMap((line) => {
    const value = line.kind === 'monthly' ? Math.min(line.value, f.target - balance) : line.value
    if (!value && line.kind === 'monthly') return []
    balance += value
    if (balance < 0) throw Error('Accantonamento insufficiente alla data indicata in «' + f.name + '».')
    if (balance > f.target)
      throw Error('Superato l’obiettivo di «' + f.name + '». Aumenta il traguardo o riduci l’importo.')
    return [{ ...line, value, balance }]
  })
}
export const fundAt = (f: Fund, date: string) => fundHistory(f, date).at(-1)?.balance ?? 0

export function reservedByDay(data: Data, account: string, dates: string[]) {
  const balances = new Map<string, number>()
  const end = dates.at(-1)
  if (!end) return balances
  for (const f of data.funds ?? []) {
    if (f.account !== account) continue
    const history = fundHistory(f, end)
    let i = 0,
      total = 0
    for (const d of dates) {
      while (i < history.length && history[i].date <= d) total = history[i++].balance
      balances.set(d, (balances.get(d) ?? 0) + total)
    }
  }
  return balances
}

export function linkable(e: Entry, account: string) {
  return e.account === account && e.sum < 0 && !e.item.investId && !e.item.yieldKey && !e.item.automaticStamp
}
export function validateFunds(data: Data) {
  const used = new Map<string, number>()
  const source = new Map<string, Entry[]>()
  for (const f of data.funds ?? []) {
    const a = data.accounts.find((a) => a.id === f.account)
    if (!a || f.start < a.start) throw Error('Verifica il conto e la data di apertura di «' + f.name + '».')
    if (f.monthly && (f.monthly.start < f.start || (f.monthly.end && f.monthly.end < f.monthly.start)))
      throw Error('Controlla le date dell’accantonamento mensile.')
    let last = f.start
    for (const c of f.changes) {
      if (c.date < f.start) throw Error('Il fondo non era ancora aperto in questa data.')
      if (c.date > last) last = c.date
      if (!c.move) continue
      if (!source.has(c.date)) source.set(c.date, records(data, c.date, c.date))
      const entry = source.get(c.date)!.find((e) => e.item.id === c.move)
      const key = c.move + ':' + c.date
      const value = (used.get(key) ?? 0) - c.value
      if (!entry || !linkable(entry, f.account) || c.value >= 0 || value > -entry.sum)
        throw Error(
          'Controlla la spesa collegata a «' +
            f.name +
            '» e la quota già coperta. Rimuovi prima il collegamento per eliminare o spostare la spesa.',
        )
      used.set(key, value)
    }
    fundHistory(f, last)
  }
}
