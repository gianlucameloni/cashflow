import type { Instrument } from './invest.js'

export type Identity = Pick<Instrument, 'isin' | 'market' | 'ticker' | 'provider'>
export type Listing = { symbol: string; quoteMarket: string }
export type Source = Identity & Pick<Instrument, 'symbol' | 'quoteMarket'>

export function binding(i: Source) {
  return JSON.stringify([i.provider, i.isin, i.ticker, i.market, i.symbol, i.quoteMarket])
}

const labels: Record<string, string> = {
  XMIL: 'Milano',
  XAMS: 'Amsterdam',
  XETR: 'Xetra',
  XFRA: 'Francoforte',
  XPAR: 'Parigi',
  XBRU: 'Bruxelles',
  XMAD: 'Madrid',
  XLIS: 'Lisbona',
  XLON: 'Londra',
  XSWX: 'Zurigo',
  XWBO: 'Vienna',
}
export function venue(market: string) {
  return Object.hasOwn(labels, market) ? labels[market] + ' (' + market + ')' : market
}
export function listingLabel(i: Pick<Source, 'symbol' | 'quoteMarket' | 'market'>) {
  return i.symbol + ' · ' + venue(i.quoteMarket ?? i.market)
}
