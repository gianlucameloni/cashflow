import type { Rate, Lock, Duty, YieldEvent } from './yieldTypes.js'
export type Account = {
  id: string
  name: string
  start: string
  value: number
  bank?: string
  allowRates?: boolean
  allowLocks?: boolean
  color?: string
  min?: number
  iban?: string
  archived?: boolean
  kind?: 'current' | 'cash' | 'deposit' | 'broker'
}
export type CardStamp = { threshold: number; amount: number }
export type CardTerms = {
  stamp?: CardStamp
  start: string
  account: string
  close: number
  pay: number
  limit: number
}
export type Card = {
  stamp?: CardStamp
  openingDebt?: number
  openingDue?: string
  openingInCycle?: boolean
  changes?: CardTerms[]
  id: string
  name: string
  start: string
  account: string
  close: number
  pay: number
  limit: number
  color?: string
  last4?: string
  circuit?: string
  archived?: boolean
}
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type Move = {
  automaticStamp?: boolean
  statementDuty?: boolean
  nextBudgetMonth?: boolean
  investId?: string
  id: string
  name: string
  start: string
  account: string
  value: number
  category: string
  merchant?: string
  tags?: string[]
  notes?: string
  to?: string
  kind?: 'income' | 'expense' | 'refund' | 'transfer' | 'adjustment'
  cost?: 'fixed' | 'variable' | 'optional'
  status?: 'planned' | 'confirmed' | 'cancelled' | 'pending'
  posting?: import('./posting.js').Posting
  frequency?: Frequency
  anchorDay?: number
  interval?: number
  end?: string
  skip?: string[]
  paused?: boolean
  pausedFrom?: string
  estimated?: boolean
  splits?: { category: string; value: number; asset?: string }[]
  batch?: string
  yieldKey?: string
  valueDate?: string
}
export type Asset = {
  id: string
  name: string
  kind: string
  debt: boolean
  history: { date: string; value: number }[]
}
export type Closing = {
  month: string
  balances: { id: string; name: string; value: number }[]
  cardDebt: number
  locked: number
  accrued: number
  income: number
  spending: number
  net: number
}
export type Data = {
  booking?: import('./posting.js').BookingSettings
  funds?: import('./funds.js').Fund[]
  reconciliations?: { account: string; date: string; value: number }[]
  invest?: import('./invest.js').Invest
  baselineDate?: string
  closings?: Closing[]
  rates?: Rate[]
  locks?: Lock[]
  duties?: Duty[]
  accounts: Account[]
  cards: Card[]
  moves: Move[]
  categories: { name: string; color: string; icon: string }[]
  rules: { match: string; category: string; merchant?: string }[]
  payments: Record<string, { date: string; paid: boolean }>
  budgets: {
    id: string
    month: string
    category: string
    value: number
    rollover?: boolean
    threshold?: number
  }[]
  goals: { id: string; name: string; target: number; saved: number; date: string }[]
  assets: Asset[]
  reports: { name: string; filters: Record<string, string> }[]
  ledgerFilters?: { name: string; filters: Record<string, string> }[]
}
export type Entry = { item: Move; date: string; account: string; sum: number; card?: Card; pay?: string }
export type Bill = {
  opening?: number // initial debt included in an open cycle, in cents
  id: string
  card: Card
  close: string
  date: string
  sum: number
  lines: Entry[]
  paid: boolean
}
export type Event = {
  yieldEvent?: YieldEvent
  name: string
  date: string
  account: string
  sum: number
  entry?: Entry
  bill?: Bill
}
export type Row = {
  reservations?: Entry[]
  pending?: Record<string, { outgoing: number; incoming: number }>
  pendingCost?: number
  transit?: number
  receivable?: number
  date: string
  events: Event[]
  purchases: Entry[]
  balances: Record<string, number>
  total: number
  cardDebt: number
  locked?: Record<string, number>
  free?: Record<string, number>
  available?: number
  accrued?: number
}
export type Props = {
  demo?: boolean
  baselineDate?: string
  onDirtyChange?: (dirty: boolean) => void
  data: Data
  save: (next: Data, reopenFrom?: string, restore?: boolean) => Promise<boolean>
  month: string
  setMonth: (m: string) => void
  page: string
  pendingOnly?: boolean
  focusAccount?: string
  statement?: { account: string; date: string; value: string }
  go: (page: string, focusAccount?: string, statement?: Props['statement']) => void
}
