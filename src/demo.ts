import { blank } from './data'
import { offsetDays, dayCount } from './analytics'
import { shift, onDay, uid, today } from './model'
import type { Move } from './types'
export function demo(month: string) {
  const d = blank(),
    start = shift(month, -12) + '-01'
  d.accounts = [
    {
      id: 'bank',
      name: 'Conto principale',
      bank: 'Fineco',
      start,
      value: 526500,
      color: '#3768d9',
      min: 100000,
    },
    { id: 'home', name: 'Spese di casa', bank: 'Revolut', start, value: 220000, color: '#9261ce' },
    {
      id: 'deposit',
      name: 'Fondo riserva',
      bank: 'Conto deposito',
      start,
      value: 750000,
      color: '#c1843b',
      kind: 'deposit',
    },
  ]
  d.cards = [
    {
      id: 'visa',
      name: 'Visa Platinum',
      circuit: 'Visa',
      last4: '4928',
      account: 'bank',
      start,
      limit: 300000,
      close: 31,
      pay: 15,
      color: '#176963',
    },
  ]
  const add = (
    name: string,
    category: string,
    value: number,
    day: number,
    account = 'bank',
    m = '',
    extra: Partial<Move> = {},
  ) =>
    d.moves.push({
      id: uid(),
      name,
      category,
      value: Math.round(value * 100),
      start: onDay(m || start.slice(0, 7), day),
      account,
      kind: value < 0 ? 'expense' : 'income',
      merchant: name,
      ...(m ? {} : { frequency: 'monthly' }),
      cost: m ? 'variable' : 'fixed',
      ...extra,
    })
  add('Stipendio', 'Stipendio', 2850, 5)
  add('Affitto', 'Casa', -980, 2)
  add('Palestra', 'Salute', -48, 9)
  add('Spotify', 'Abbonamenti', -11.99, 13, 'visa')
  add('Netflix', 'Abbonamenti', -17.99, 7, 'visa')
  add('Fibra', 'Utenze', -29.9, 22, 'home')
  add('Spese di casa', '', -280, 6, 'bank', '', { kind: 'transfer', to: 'home' })
  add('Assicurazione auto', 'Trasporti', -395, 28, 'bank', '', { interval: 6 })
  for (let i = 0; i < 13; i++) {
    const m = shift(month, i - 12)
    add('Esselunga', 'Alimentari', -84 - i * 3.1, 4, 'home', m)
    add('Trenitalia', 'Trasporti', -61.9, 11, 'visa', m)
    add('Elettricità', 'Utenze', -75 - i, 17, 'home', m)
    add('Osteria del Porto', 'Ristorazione', -72 - i, 18, 'visa', m)
    add('Coop', 'Alimentari', -79.44, 20, 'bank', m)
    add('Libreria', 'Shopping', -34.75, 23, 'visa', m)
    add('Weekend', 'Viaggi', -234 - i * 6, 24, 'visa', m)
    if (i % 3 === 0) add('Consulenza', 'Finanza', 620, 21, 'bank', m)
  }
  d.invest = {
    portfolios: [{ id: 'directa', name: 'Directa', account: 'bank' }],
    instruments: [
      {
        id: 'swda',
        name: 'iShares Core MSCI World UCITS ETF',
        ticker: 'SWDA',
        market: 'XMIL',
        isin: 'IE00B4L5Y983',
        provider: 'manual',
        symbol: 'SWDA',
        assetClass: 'Azionario',
        region: 'Mercati sviluppati',
        distribution: 'acc',
      },
    ],
    trades: [
      {
        id: 'synthetic',
        kind: 'opening',
        portfolio: 'directa',
        instrument: 'swda',
        date: start,
        quantity: 200,
        price: 92.5,
        fees: 0,
        tax: 0,
      },
    ],
    quotes: Array.from(
      { length: dayCount({ from: start, to: today().startsWith(month) ? today() : month + '-01' }) },
      (_, i) => {
        const date = offsetDays(start, i)
        const price = date.startsWith(month)
          ? 102.25
          : Math.round((92.5 + i * 0.027 + Math.sin(i / 15) * 2 + Math.sin(i / 4) * 0.4) * 100) / 100
        return { instrument: 'swda', date, source: 'Demo', price }
      },
    ),
    plans: [],
  }
  d.goals = [
    {
      id: 'holiday',
      name: 'Viaggio in Giappone',
      target: 450000,
      saved: 275000,
      date: shift(month, 8) + '-01',
    },
  ]
  d.budgets = ['', 'Alimentari', 'Viaggi', 'Trasporti', 'Abbonamenti'].map((category, i) => ({
    id: uid(),
    month,
    category,
    value: [230000, 36000, 35000, 25000, 4000][i],
    threshold: 80,
  }))
  d.rates = [
    {
      id: 'bank-demo',
      account: 'bank',
      start,
      interval: 3,
      rate: 2.5,
      tax: 26,
      basis: 365,
      compound: true,
      max: 2500000,
    },
  ]
  d.locks = [
    {
      id: 'deposit-demo',
      name: 'Deposito 12 mesi',
      account: 'deposit',
      start: shift(month, -6) + '-01',
      end: shift(month, 6) + '-01',
      value: 400000,
      rate: 3.5,
      tax: 26,
      basis: 365,
      interval: 3,
      release: 'partial',
      notice: 15,
      paid: 'keep',
      pending: 'reprice',
      earlyRate: 0.5,
      residual: 50000,
    },
  ]
  d.duties = [
    {
      id: 'stamp-demo',
      account: 'deposit',
      start,
      interval: 12,
      kind: 'percent',
      base: 'closing',
      value: 0.2,
    },
  ]
  return d
}
