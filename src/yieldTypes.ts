// All amounts integer cents; percentages in percentage points (3 = 3%).
export type RateBase = {
  id: string
  account: string
  start: string
  rate: number
  tax: number
  basis: 365 | 360 | 'actual'
  interval: number // calendar months 1,3,6,12 or custom. Lock 0=maturity, -1=advance
  payout?: string // account id, default same
  compound?: boolean // free interest counts from next day; lock adds net to locked principal
  notes?: string
}
export type Rate = RateBase & {
  continuation?: boolean
  carry?: number // gross accrued before start, already excluded from the available balance
  end?: string // inclusive; subsequent terms supersede earlier permanently
  min?: number // threshold to qualify
  max?: number // cap
  mode?: 'progressive' | 'threshold'
  tiers?: { from: number; rate: number }[] // from >0, ascending
}
export type Duty = {
  firstPeriodStart?: string // only affects the initial stamp, never the ledger start
  continuation?: boolean
  id: string
  account: string
  start: string
  end?: string
  interval: number // calendar months
  kind: 'fixed' | 'percent' | 'bank'
  value: number // annual cents fixed or percentage points
  threshold?: number // above average
  base: 'average' | 'closing'
  fee?: number // fee in cents per period
}
export type Exit = { date: string; value: number } // request date, original principal
export type LockChange = Pick<RateBase, 'rate' | 'tax' | 'basis'> & {
  date: string
  fixed?: number
  percent?: number
  earlyRate?: number
  paid: 'keep' | 'recover'
  pending: 'keep' | 'lose' | 'reprice'
}
export type Lock = RateBase & {
  // At start of day. Amounts refer to the unredeemed principal only.
  opening?: { date: string; remaining?: number; lastPaid?: string; gross?: number; paid?: number }
  changes?: LockChange[]
  name: string
  value: number
  signed?: string
  end: string // maturity exclusive
  destination?: string
  renew?: boolean // repeat same day span until optional renewUntil (last allowed renewal start)
  renewUntil?: string
  release: 'none' | 'full' | 'partial'
  notice: number
  transferDays?: number
  residual?: number
  fixed?: number
  percent?: number
  earlyRate?: number
  paid: 'keep' | 'recover'
  pending: 'keep' | 'lose' | 'reprice'
  exits?: Exit[]
}
export type StampPart = {
  from: string
  to: string
  days: number
  yearDays: number
  basis: number
  rate?: number
  securities?: boolean
  atCost?: boolean
  average: boolean
  unconfirmed?: boolean
}
export type YieldEvent = {
  stampParts?: StampPart[]
  arrival?: string
  key: string
  date: string
  account: string
  source: string
  product: string
  name: string
  kind: 'interest' | 'tax' | 'stamp' | 'fee' | 'penalty' | 'recovery' | 'lock' | 'release' | 'renew'
  sum: number // signed cash amount; lock/release/renew are informational, positive principal, never income
  matched?: string // move id
}
export type YieldDay = {
  date: string
  account: string
  balance: number
  locked: number
  free: number
  eligible: number
  accrued: number // unsettled net, cents
  gross: number // day's accrual, fractional cents
  rate: number // annual blended gross % on eligible
}
export type Projection = { events: YieldEvent[]; days: YieldDay[] }
