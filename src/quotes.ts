import { z } from 'zod'
import type { Instrument, Quote } from './invest.js'
import type { Data } from './types.js'
import { offsetDays } from './analytics.js'

const date = z.iso.date()
const price = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number).pipe(z.number().positive().max(1e8))
const twelve = z.object({
  meta: z.object({ symbol: z.string(), mic_code: z.string(), currency: z.literal('EUR') }),
  values: z.array(z.object({ datetime: date, close: price })),
})
const eod = z.array(z.object({ date, close: price }))
const matches = z.array(
  z.object({
    Code: z.string(),
    Exchange: z.string(),
    Currency: z.string().nullish(),
    ISIN: z.string().nullish(),
  }),
)

// Never include upstream URLs, response bodies or tokens in API errors.
async function request(url: URL, get: typeof fetch) {
  const res = await get(url, { redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw Error()
  return res.json()
}
async function download(i: Instrument, from: string, to: string, key: string, get: typeof fetch) {
  if (i.provider === 'twelve') {
    const url = new URL('https://api.twelvedata.com/time_series')
    url.search = new URLSearchParams({
      symbol: i.symbol,
      mic_code: i.market,
      interval: '1day',
      adjust: 'none',
      start_date: from,
      end_date: to,
      apikey: key,
      outputsize: '366',
    }).toString()
    const { meta, values } = twelve.parse(await request(url, get))
    if (meta.mic_code !== i.market || meta.symbol !== i.symbol || i.symbol !== i.ticker) throw Error()
    return values.map((v) => ({ date: v.datetime, close: v.close }))
  }
  // EOD rows have no currency or listing identifiers. Check the directory first.
  const exchanges: Record<string, string> = { XMIL: 'MI', XETR: 'XETRA', XAMS: 'AS', XPAR: 'PA', XBRU: 'BR' }
  const exchange = exchanges[i.market]
  if (!exchange || i.symbol !== i.ticker + '.' + exchange) throw Error()
  const lookup = new URL('https://eodhd.com/api/search/' + encodeURIComponent(i.isin))
  lookup.search = new URLSearchParams({ api_token: key, fmt: 'json', limit: '100' }).toString()
  const listings = matches.parse(await request(lookup, get))
  if (
    !listings.some(
      (l) => l.Code === i.ticker && l.Exchange === exchange && l.ISIN === i.isin && l.Currency === 'EUR',
    )
  )
    throw Error()
  const url = new URL('https://eodhd.com/api/eod/' + encodeURIComponent(i.symbol))
  url.search = new URLSearchParams({ api_token: key, fmt: 'json', period: 'd', from, to }).toString()
  return eod.parse(await request(url, get))
}

export function romeClock(now = new Date()) {
  const clock = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Rome',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(now)
  const day = clock.slice(0, 10)
  return { day, through: clock.slice(-5, -3) >= '22' ? day : offsetDays(day, -1) }
}
export async function collectPrices(
  data: Data,
  through: string,
  env: NodeJS.ProcessEnv = process.env,
  get: typeof fetch = fetch,
) {
  const inv = data.invest
  const quotes: Quote[] = []
  const messages: string[] = []
  const closed = data.closings?.at(-1)?.month ?? ''
  for (const i of inv?.instruments ?? []) {
    if (i.provider === 'manual') continue
    const name = i.provider === 'twelve' ? 'TWELVE_DATA_API_KEY' : 'EODHD_API_TOKEN'
    const key = env[name]?.trim()
    if (!key) {
      messages.push(i.ticker + ' · Configura ' + name + ' sul server.')
      continue
    }
    const existing = new Set(inv!.quotes.filter((q) => q.instrument === i.id).map((q) => q.date))
    try {
      // Re-read a rolling year to fill gaps without overwriting manual or frozen data.
      const from = offsetDays(through, -363)
      const rows = await download(i, from, through, key, get)
      if (!rows.length) throw Error()
      const before = quotes.length
      for (const row of rows) {
        const d = row.date
        if (d > through || d < from || d.slice(0, 7) <= closed || existing.has(d)) continue
        const value = Math.round(row.close * 1e6) / 1e6
        if (value <= 0) continue
        quotes.push({
          instrument: i.id,
          date: d,
          price: value,
          source: i.provider === 'twelve' ? 'Twelve Data' : 'EODHD',
        })
        existing.add(d)
      }
      messages.push(i.ticker + ' · Nuove chiusure: ' + (quotes.length - before))
    } catch {
      messages.push(i.ticker + ' · Dati non verificabili. Controlla chiave, piano, simbolo e mercato in EUR.')
    }
  }
  if (!messages.length) messages.push('Seleziona un fornitore in Strumenti per attivare gli aggiornamenti.')
  return { quotes, messages }
}
