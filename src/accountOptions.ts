import type { Account, Data } from './types'

// Older ledgers have no explicit preferences. Only infer from contracts on this account.
export function accountOptions(data: Data, account: Account) {
  const bank = account.kind !== 'cash'
  return {
    rates: bank && (account.allowRates ?? !!data.rates?.some((r) => r.account === account.id)),
    locks: bank && (account.allowLocks ?? !!data.locks?.some((l) => l.account === account.id)),
  }
}

export const accountTypes = {
  current: 'Conto corrente',
  cash: 'Contanti',
  deposit: 'Conto deposito',
  broker: 'Conto broker',
}

export function accountSubtitle(account: Account) {
  const type = accountTypes[account.kind ?? 'current']
  const bank = account.bank?.trim()
  return bank && bank.localeCompare(type, 'it', { sensitivity: 'base' }) !== 0 ? bank + ' · ' + type : type
}
