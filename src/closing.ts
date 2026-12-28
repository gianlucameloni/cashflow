import { income, spend, splitEntries, sum, wealthAt } from './analytics.js'
import { pendingEntries, forecast, onDay, rawForecast, records, today } from './model.js'
import { hasYield, project } from './yields.js'
import type { Closing, Data } from './types.js'

export const lastClosed = (data: Data) => data.closings?.at(-1)?.month ?? ''

export function closing(data: Data, month: string): Closing {
  const end = onDay(month, 31)
  const row = forecast(data, month, '', true).rows.at(-1)!
  const actual = records(data, '1900-01-01', end).filter((e) => e.item.status !== 'planned')
  const lines = splitEntries(actual.filter((e) => e.date >= month + '-01'))
  return {
    month,
    balances: data.accounts
      .filter((a) => a.start <= end)
      .map((a) => ({ id: a.id, name: a.name, value: row.balances[a.id] }))
      .sort(byId),
    cardDebt: row.cardDebt,
    locked: Object.values(row.locked ?? {}).reduce((n, x) => n + x, 0),
    accrued: row.accrued ?? 0,
    income: sum(lines, income),
    spending: sum(lines, spend),
    net: wealthAt(data.assets, row, actual, data.invest).net,
  }
}

function byId(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

// Compare dated inputs, including changes that cancel out at month end.
// Ignore later exceptions and term revisions so open months can still be edited.
function history(data: Data, month: string) {
  const end = onDay(month, 31)
  const started = (item: { start: string }) => item.start <= end
  const through = (d?: string) => (d && d <= end ? d : undefined)
  const trades = data.invest?.trades.filter((t) => t.date <= end || through(t.due)) ?? []
  const plans =
    data.invest?.plans.filter(started).map(({ end: until, skip, ...p }) => ({
      ...p,
      end: through(until),
      skip: (skip ?? []).filter(through).sort(),
    })) ?? []
  const used = [...trades, ...plans]
  const quotes = data.invest?.quotes.filter((q) => q.date <= end) ?? []
  return {
    funds: (data.funds ?? [])
      .filter(started)
      .map(({ monthly, changes, ...f }) => ({
        ...f,
        monthly:
          monthly && started(monthly)
            ? { ...monthly, end: monthly.end === end ? undefined : through(monthly.end) }
            : undefined,
        changes: changes.filter((c) => c.date <= end),
      }))
      .sort(byId),
    trades,
    plans,
    quotes,
    portfolios:
      data.invest?.portfolios
        .filter((p) => used.some((t) => t.portfolio === p.id || ('to' in t && t.to === p.id)))
        .map(({ id, account, duty }) => ({ id, account, duty: duty && started(duty) ? duty : undefined }))
        .sort(byId) ?? [],
    instruments:
      data.invest?.instruments
        .filter((i) => used.some((t) => t.instrument === i.id) || quotes.some((q) => q.instrument === i.id))
        .map(({ id, isin, market, ticker }) => ({ id, isin, market, ticker }))
        .sort(byId) ?? [],
    accounts: data.accounts
      .filter(started)
      .map(({ id, name, start, value, kind }) => ({ id, name, start, value, kind }))
      .sort(byId),
    cards: data.cards
      .filter(started)
      .map(({ archived, color, changes, ...c }) => ({ ...c, changes: (changes ?? []).filter(started) }))
      .sort(byId),
    moves: data.moves
      .filter((m) => started(m) || through(m.valueDate) || through(m.yieldKey?.split(':')[1]))
      .map(({ end: until, skip, paused, pausedFrom, ...m }) => {
        const pause = paused && through(pausedFrom ?? today())
        return {
          ...m,
          end: until === end ? undefined : through(until),
          skip: (skip ?? []).filter(through).sort(),
          paused: !!pause,
          pausedFrom: pause || undefined,
        }
      })
      .sort(byId),
    payments: Object.entries(data.payments)
      .filter(([, p]) => p.date <= end)
      .sort(([a], [b]) => byId({ id: a }, { id: b })),
    budgets: data.budgets.filter((b) => b.month <= month).sort(byId),
    assets: data.assets
      .map((a) => ({ ...a, history: a.history.filter((h) => h.date <= end) }))
      .filter((a) => a.history.length)
      .sort(byId),
    rates: (data.rates ?? []).filter(started).sort(byId),
    duties: (data.duties ?? []).filter(started).sort(byId),
    locks: (data.locks ?? [])
      .filter((l) => (l.opening?.date ?? l.start) <= end)
      .map(({ exits, changes, ...l }) => ({
        ...l,
        exits: (exits ?? []).filter((e) => e.date <= end),
        changes: (changes ?? []).filter((c) => c.date <= end),
      }))
      .sort(byId),
  }
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function changesClosedHistory(before: Data, after: Data) {
  const month = lastClosed(before)
  if (!month) return false
  if (!equal(history(before, month), history(after, month))) return true
  if (!equal(before.payments, after.payments)) {
    // A postponed payment can remove an automatic settlement from a closed month.
    const bills = (d: Data) =>
      rawForecast(d, month)
        .bills.filter((b) => b.date <= onDay(month, 31))
        .map(({ id, date, paid, sum }) => ({ id, date, paid, sum }))
        .sort(byId)
    if (!equal(bills(before), bills(after))) return true
  }
  // A new condition immediately after the boundary can trigger an additional
  // settlement on the last closed day, even if its own date is in the future.
  if (!equal(before.rates, after.rates) || !equal(before.duties, after.duties)) {
    const events = (d: Data) => (hasYield(d) ? project(d, onDay(month, 31)).events : [])
    if (!equal(events(before), events(after))) return true
  }
  return false
}

export class ClosedHistoryError extends Error {}

export function checkClosingUpdate(before: Data, after: Data, reopenFrom?: string) {
  const saved = before.closings ?? []
  const next = after.closings ?? []
  const last = lastClosed(before)
  if (reopenFrom !== undefined) {
    if (
      !saved.some((c) => c.month === reopenFrom) ||
      !equal(
        saved.filter((c) => c.month < reopenFrom),
        next,
      ) ||
      !equal({ ...before, closings: undefined }, { ...after, closings: undefined })
    )
      throw Error('Riapri il periodo separatamente dalle altre modifiche.')
    return
  }
  if (!equal(saved, next.slice(0, saved.length)) || changesClosedHistory(before, after))
    throw new ClosedHistoryError(
      'Storico consolidato fino a ' +
        last +
        '. Apri Periodi e riapri le chiusure interessate prima di modificare i dati o ripristinare il backup.',
    )
  if (next.length > saved.length && next.at(-1)!.month < today().slice(0, 7) && hasYield(after))
    project(after, onDay(next.at(-1)!.month, 31), true)
  for (let i = saved.length; i < next.length; i++) {
    const c = next[i]
    if (c.month >= today().slice(0, 7) || (i > 0 && c.month <= next[i - 1].month))
      throw Error('Scegli un mese concluso successivo all’ultima chiusura.')
    if (pendingEntries(after, onDay(c.month, 31), today()).length)
      throw Error('Verifica le operazioni in attesa prima di consolidare il mese.')
    if (!equal(c, closing(after, c.month)))
      throw Error('Il riepilogo di chiusura non coincide con i dati del mese ' + c.month + '.')
  }
}
