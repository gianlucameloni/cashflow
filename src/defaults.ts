import { cardAt } from './model.js'
import { immediate, type BookingSettings } from './posting.js'
import type { Account, Card, Data, Move } from './types.js'

// Optional choices for new entries. "preferred" covers every use left empty.
export type DefaultUse = 'expense' | 'income' | 'from' | 'to'
export type DefaultSources = Partial<Record<DefaultUse, string>>
export const useNames: Record<DefaultUse, string> = {
  expense: 'Spese e rimborsi',
  income: 'Entrate',
  from: 'Giroconti in uscita',
  to: 'Giroconti in entrata',
}
export const cardUses: DefaultUse[] = ['expense']

export function useFor(kind: Move['kind'] | 'expense'): DefaultUse | undefined {
  if (kind === 'income') return 'income'
  if (kind === 'transfer') return 'from'
  return kind === 'adjustment' ? undefined : 'expense'
}

type Options = { use?: DefaultUse; date: string; banks?: Account[] }
// Skip archived or not yet active choices. With "banks" a card stands for its account.
export function defaultSource(data: Data, { use, date, banks }: Options): string {
  const usable = (a: Account | Card) => !a.archived && a.start <= date
  for (const id of [use && data.booking?.sources?.[use], data.booking?.preferred]) {
    const card = data.cards.find((c) => c.id === id)
    if (card && !usable(card)) continue
    if (card && !banks) return card.id
    const account = (banks ?? data.accounts).find((a) => a.id === (card ? cardAt(card, date).account : id))
    if (account && usable(account)) return account.id
  }
  const list = banks ?? data.accounts
  return (list.find(usable) ?? list.find((a) => !a.archived) ?? list[0])?.id ?? ''
}
// Never guess where money goes. Propose only an explicit choice.
export function defaultDestination(data: Data, from: string, date: string) {
  const id = data.booking?.sources?.to
  return data.accounts.find((a) => a.id === id && a.id !== from && !a.archived && a.start <= date)?.id
}

export type DefaultKey = DefaultUse | 'preferred'
export const keyNames: Record<DefaultKey, string> = { ...useNames, preferred: 'Tutto il resto' }
export function defaultKeys(data: Data, id: string): DefaultKey[] {
  const { sources, preferred } = data.booking ?? {}
  return (Object.keys(keyNames) as DefaultKey[]).filter(
    (key) => (key === 'preferred' ? preferred : sources?.[key]) === id,
  )
}
// Assign one account or card to the chosen uses. Leave the choices of the others alone.
export function assignDefaults(data: Data, id: string, keys: DefaultKey[]): BookingSettings {
  const booking = data.booking ?? { defaults: immediate, instruments: {} }
  const sources: DefaultSources = { ...booking.sources }
  for (const key of Object.keys(useNames) as DefaultUse[]) {
    if (keys.includes(key)) sources[key] = id
    else if (sources[key] === id) delete sources[key]
  }
  const preferred = keys.includes('preferred')
    ? id
    : booking.preferred === id
      ? undefined
      : booking.preferred
  return { ...booking, sources, preferred }
}
