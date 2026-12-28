import type { Data } from './types.js'
export const sections = {
  accounts: 'Conti',
  cards: 'Carte',
  moves: 'Movimenti',
  categories: 'Categorie',
  rules: 'Regole',
  payments: 'Addebiti',
  budgets: 'Budget',
  goals: 'Obiettivi',
  assets: 'Patrimonio',
  reports: 'Report',
  ledgerFilters: 'Filtri dei movimenti',
  rates: 'Tassi',
  locks: 'Vincoli',
  duties: 'Costi',
  closings: 'Periodi',
  invest: 'Investimenti',
  reconciliations: 'Riconciliazioni',
  baselineDate: 'Data iniziale',
  funds: 'Fondi',
}
const collections = [
  'moves',
  'accounts',
  'cards',
  'budgets',
  'goals',
  'assets',
  'rates',
  'locks',
  'duties',
  'funds',
] as const
export function changes(old: Data, current: Data) {
  return (Object.keys(sections) as (keyof typeof sections)[])
    .filter((k) => JSON.stringify(old[k]) !== JSON.stringify(current[k]))
    .map((k) => sections[k])
}
export function deleted(old: Data, current: Data) {
  return collections.flatMap((k) => {
    const existing = new Set(current[k]?.map((i) => i.id))
    return (old[k] ?? [])
      .filter((x) => !existing.has(x.id))
      .map((x) => ({
        key: k,
        id: x.id,
        title: ('name' in x ? x.name : 'category' in x ? x.category : undefined) || sections[k],
      }))
  })
}
