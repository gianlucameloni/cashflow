import type { Account, Data } from './types'

// Older ledgers have no explicit preferences. Only infer from contracts on this account.
export function accountOptions(data: Data, account: Account) {
  const bank = account.kind !== 'cash'
  return {
    rates: bank && (account.allowRates ?? !!data.rates?.some((r) => r.account === account.id)),
    locks: bank && (account.allowLocks ?? !!data.locks?.some((l) => l.account === account.id)),
  }
}
