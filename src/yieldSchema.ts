import { firstPeriod } from './duty.js'
import { z } from 'zod'
import type { Data } from './types.js'
const pct = z.number().min(0).max(100)
const amount = z.int().min(0).max(1e13)
const date = z.iso.date().refine((d) => d >= '1900' && d < '2200')
const id = z.string().regex(/^[\w-]{1,100}$/)
const interval = z.int().min(1).max(12)
const common = { id, account: id, start: date, end: date.optional(), interval }
const interest = {
  ...common,
  rate: pct,
  tax: pct,
  basis: z.union([z.literal('actual'), z.literal(365), z.literal(360)]),
  payout: id.optional(),
  compound: z.boolean().optional(),
  notes: z.string().max(4000).optional(),
}
export const yieldFields = {
  rates: z
    .array(
      z.object({
        ...interest,
        continuation: z.boolean().optional(),
        carry: amount.optional(),
        min: amount.optional(),
        max: amount.optional(),
        mode: z.enum(['progressive', 'threshold']).optional(),
        tiers: z.array(z.object({ from: amount.positive(), rate: pct })).optional(),
      }),
    )
    .optional(),
  duties: z
    .array(
      z.object({
        ...common,
        firstPeriodStart: date.optional(),
        continuation: z.boolean().optional(),
        kind: z.enum(['fixed', 'percent', 'bank']),
        base: z.enum(['closing', 'average']),
        value: z.number().min(0).max(1e13),
        threshold: amount.optional(),
        fee: amount.optional(),
      }),
    )
    .optional(),
  locks: z
    .array(
      z.object({
        ...interest,
        interval: z.int().min(-1).max(12),
        name: z.string().trim().min(1).max(150),
        opening: z
          .object({
            date,
            remaining: amount.positive().optional(),
            lastPaid: date.optional(),
            gross: amount.optional(),
            paid: amount.optional(),
          })
          .optional(),
        changes: z
          .array(
            z.object({
              date,
              rate: pct,
              tax: pct,
              basis: interest.basis,
              fixed: amount.optional(),
              percent: pct.optional(),
              earlyRate: pct.optional(),
              paid: z.enum(['keep', 'recover']),
              pending: z.enum(['keep', 'lose', 'reprice']),
            }),
          )
          .optional(),
        signed: date.optional(),
        value: amount.positive(),
        end: date,
        destination: id.optional(),
        renew: z.boolean().optional(),
        renewUntil: date.optional(),
        release: z.enum(['none', 'full', 'partial']),
        transferDays: z.int().min(0).max(365).optional(),
        notice: z.int().min(0).max(3650),
        residual: amount.optional(),
        fixed: amount.optional(),
        percent: pct.optional(),
        earlyRate: pct.optional(),
        paid: z.enum(['keep', 'recover']),
        pending: z.enum(['keep', 'lose', 'reprice']),
        exits: z.array(z.object({ date, value: amount.positive() })).optional(),
      }),
    )
    .optional(),
}
export function validateYields(data: Data) {
  const valid = (id: string, d: string) =>
    data.accounts.some((a) => a.id === id && a.start <= d && a.kind !== 'cash')
  for (const t of [...(data.rates ?? []), ...(data.locks ?? []), ...(data.duties ?? [])]) {
    const since = 'release' in t ? (t.opening?.date ?? t.start) : t.start
    if (!valid(t.account, since) || (t.end && t.end < t.start))
      throw Error('Verifica il conto e le date delle condizioni economiche')
    if ('payout' in t && t.payout && !valid(t.payout, since))
      throw Error('Conto di accredito non disponibile alla decorrenza')
  }
  for (const list of [data.rates ?? [], data.duties ?? []]) {
    if (new Set(list.map((t) => t.account + t.start)).size !== list.length)
      throw Error('Esiste già una condizione con la stessa decorrenza')
  }
  for (const t of data.rates ?? []) {
    if (t.carry && t.start !== data.accounts.find((a) => a.id === t.account)?.start)
      throw Error('Gli interessi pregressi vanno indicati alla data iniziale del conto.')
    if (
      (t.max !== undefined && t.max < (t.min ?? 0)) ||
      t.tiers?.some((v, i, list) => i > 0 && list[i - 1].from >= v.from)
    )
      throw Error('Controlla limiti e ordine degli scaglioni')
  }
  for (const t of data.duties ?? []) {
    if (t.firstPeriodStart) {
      const first = firstPeriod(t, data.duties!)
      if (!first || t.firstPeriodStart < first || t.firstPeriodStart > t.start)
        throw Error('Verifica la data iniziale del primo periodo di bollo.')
    }
    if (t.kind === 'percent' ? t.value > 100 : t.kind === 'fixed' && !Number.isInteger(t.value))
      throw Error('Bollo non valido')
  }
  for (const l of data.locks ?? []) {
    if (l.start >= l.end || (l.signed && l.signed > l.start) || (l.renewUntil && l.renewUntil < l.end))
      throw Error('Date del vincolo non valide')
    if (l.destination && !valid(l.destination, l.opening?.date ?? l.start))
      throw Error('Conto di rimborso non disponibile alla decorrenza')
    if (l.compound && l.payout && l.payout !== l.account)
      throw Error('La capitalizzazione richiede accredito sullo stesso conto')
    const opening = l.opening
    if (opening) {
      if (
        opening.date !== data.accounts.find((a) => a.id === l.account)?.start ||
        opening.date <= l.start ||
        opening.date >= l.end
      )
        throw Error('Il vincolo preesistente deve essere attivo alla data iniziale del conto.')
      if (opening.lastPaid && (opening.lastPaid < l.start || opening.lastPaid >= opening.date))
        throw Error('Verifica la data dell’ultima liquidazione precedente al saldo iniziale.')
      if (l.interval === -1 && opening.gross) throw Error('Gli interessi anticipati risultano già pagati.')
    }
    const changeDates = new Set<string>()
    for (const c of l.changes ?? []) {
      if (c.date <= l.start || c.date >= l.end || changeDates.has(c.date))
        throw Error('Verifica la decorrenza delle modifiche al vincolo.')
      changeDates.add(c.date)
    }
    let left = l.value
    let openingApplied = false
    function applyOpening() {
      if (!opening || openingApplied) return
      if (opening.remaining !== undefined) {
        if (opening.remaining > left)
          throw Error('Il capitale residuo supera quello rimasto dopo gli svincoli precedenti.')
        left = opening.remaining
      }
      if (left <= 0) throw Error('Il vincolo non ha capitale residuo alla data iniziale del conto.')
      openingApplied = true
    }
    const requests = new Set<string>()
    for (const exit of [...(l.exits ?? [])].sort((a, b) => a.date.localeCompare(b.date))) {
      const effective = Date.parse(exit.date) + l.notice * 86400000
      const historical = opening && effective < Date.parse(opening.date)
      if (!historical) applyOpening()
      if (
        exit.date < l.start ||
        effective <= Date.parse(l.start) ||
        effective >= Date.parse(l.end) ||
        requests.has(exit.date)
      )
        throw Error('Data di svincolo non valida o già utilizzata')
      requests.add(exit.date)
      left -= exit.value
      if (
        (!historical && l.release === 'none') ||
        left < 0 ||
        (!historical && left > 0 && (l.release === 'full' || left < (l.residual ?? 0)))
      )
        throw Error('Importo di svincolo non consentito')
    }
    applyOpening()
  }
  const links = new Set<string>()
  for (const m of data.moves) {
    if (
      m.valueDate &&
      (m.frequency || !data.accounts.some((a) => a.id === m.account && a.start <= m.valueDate!))
    )
      throw Error('La data valuta richiede un movimento singolo su conto attivo')
    if (m.yieldKey) {
      if (
        links.has(m.yieldKey) ||
        m.frequency ||
        m.to ||
        m.splits?.length ||
        m.kind === 'adjustment' ||
        (m.status && m.status !== 'confirmed') ||
        !data.accounts.some((a) => a.id === m.account)
      )
        throw Error('Verifica il collegamento al rendimento')
      links.add(m.yieldKey)
    }
  }
}
