import { dateKey, local, today, uid } from './ledger'
import type { Invest, Trade } from './invest'

export const fields = {
  date: ['Data', 'Data operazione', 'Data eseguito', 'Data contabile'],
  kind: ['Operazione', 'Causale', 'Tipo', 'Segno'],
  instrument: ['ISIN', 'Ticker', 'Simbolo', 'Strumento'],
  quantity: ['Quantità', 'Quantita', 'Q.tà', 'Quote'],
  price: ['Prezzo', 'Prezzo unitario', 'Prezzo medio'],
  fees: ['Commissioni', 'Spese', 'Commissione'],
  tax: ['Imposte', 'Imposta', 'Ritenuta'],
  currency: ['Divisa', 'Valuta di negoziazione', 'Currency'],
}
export type Mapping = Record<keyof typeof fields, string>
export const keys = Object.keys(fields) as (keyof Mapping)[]
export function suggestColumns(headers: string[]): Mapping {
  return Object.fromEntries(
    keys.map((k) => [
      k,
      fields[k].map((a) => headers.find((h) => h.toLowerCase() === a.toLowerCase())).find(Boolean) || '',
    ]),
  ) as Mapping
}
export function decimal(input: string, places = 6) {
  const clean = input.trim().replace(/\s*€$/, '')
  const raw = /^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(clean) ? clean.replaceAll('.', '') : clean
  if (!new RegExp('^[+-]?\\d+([.,]\\d{1,' + places + '})?$').test(raw)) return NaN
  return Number(raw.replace(',', '.'))
}
function signature(t: Trade) {
  return JSON.stringify([t.portfolio, t.instrument, t.date, t.kind, t.quantity, t.price])
}
export function previewTrades(
  invest: Invest,
  portfolio: string,
  rows: Record<string, string>[],
  mapping: Mapping,
  start: string,
) {
  const through = today()
  const seen = new Set(invest.trades.map(signature))
  return rows.map((row, index) => {
    const get = (k: keyof Mapping) => (mapping[k] ? row[mapping[k]]?.trim() || '' : '')
    const parts = get('date')
      .split(/[ T]/)[0]
      .split(/[.\/-]/)
    if (parts[0].length !== 4) parts.reverse()
    const date = parts.map((x) => x.padStart(2, '0')).join('-')
    const kind = get('kind').toUpperCase()
    const symbol = get('instrument').toUpperCase()
    const matches = invest.instruments.filter((i) =>
      [i.isin, i.ticker, i.symbol].some((v) => v.toUpperCase() === symbol),
    )
    const sell = /^(V|SELL|VENDITA|VENDUTO)$/.test(kind)
    const fee = (k: 'fees' | 'tax') => Math.round(Math.abs(decimal(get(k) || '0', 2)) * 100)
    const trade: Trade = {
      id: uid(),
      portfolio,
      instrument: matches[0]?.id || '',
      date,
      kind: sell ? 'sell' : 'buy',
      quantity: Math.abs(decimal(get('quantity'))),
      price: decimal(get('price')),
      fees: fee('fees'),
      tax: fee('tax'),
    }
    const reason =
      !/^\d{4}-\d\d-\d\d$/.test(date) || dateKey(local(date)) !== date || date < start || date > through
        ? 'Data non valida, futura o prima del saldo'
        : !symbol || !matches.length
          ? 'Strumento sconosciuto'
          : matches.length > 1
            ? 'Strumento ambiguo'
            : !sell && !/^(A|C|BUY|ACQUISTO|ACQUISTATO|COMPRA)$/.test(kind)
              ? 'Operazione non riconosciuta'
              : mapping.currency && get('currency').toUpperCase() !== 'EUR'
                ? 'Verifica la divisa'
                : !trade.quantity || !(trade.price > 0) || !Number.isFinite(trade.fees + trade.tax)
                  ? 'Importo non valido'
                  : ''
    const key = signature(trade)
    const duplicate = seen.has(key)
    if (!reason) seen.add(key)
    return { index, trade, reason, duplicate, symbol }
  })
}
