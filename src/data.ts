import type { Data } from './types.js'
export function blank(): Data {
  const names = [
    'Alimentari',
    'Casa',
    'Utenze',
    'Ristorazione',
    'Trasporti',
    'Salute',
    'Shopping',
    'Svago',
    'Abbonamenti',
    'Viaggi',
    'Finanza',
    'Imposte',
    'Regali',
    'Stipendio',
    'Rimborsi',
    'Altro',
  ]
  return {
    accounts: [],
    cards: [],
    moves: [],
    rules: [],
    payments: {},
    budgets: [],
    goals: [],
    assets: [],
    reports: [],
    categories: names.map((name, i) => ({
      name,
      color: ['#08786f', '#6962cf', '#dc8245', '#c85c7a', '#4e86cb', '#709941'][i % 6],
      icon: [...'🛒🏠💡🍕🚗💊🛍🎬📺✈🏦📄🎁💼💸📦'][i],
    })),
  }
}
