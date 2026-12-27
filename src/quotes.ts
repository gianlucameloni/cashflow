import type { DatabaseSync } from 'node:sqlite'
import { quoteQuota, QuoteError } from './quoteQuota.js'
import { z } from 'zod'
import type { Instrument, Quote } from './invest.js'
import type { Data } from './types.js'
import { offsetDays } from './analytics.js'

const date = z.iso.date()
const price = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().positive().max(1e8))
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

class ProviderLimit extends QuoteError {
  constructor() {
    super('Limite del fornitore raggiunto. Riprova più tardi.')
  }
}

// Never include upstream URLs, response bodies or tokens in API errors.
async function request(url: URL, get: typeof fetch) {
  const res = await get(url, { redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (res.status === 429) throw new ProviderLimit()
  if (res.status === 401 || res.status === 403)
    throw new QuoteError('Accesso negato. Verifica chiave e piano.')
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
    const payload = await request(url, get)
    if (payload?.code === 429) throw new ProviderLimit()
    const { meta, values } = twelve.parse(payload)
    if (meta.mic_code !== i.market || meta.symbol !== i.symbol || i.symbol !== i.ticker) throw Error()
    return values.map((v) => ({ date: v.datetime, close: v.close }))
  }
  // EOD rows have no currency or listing identifiers. Check the directory first.
  const exchanges: Record<string, string> = { XMIL: 'MI', XETR: 'XETRA', XAMS: 'AS', XPAR: 'PA', XBRU: 'BR' }
  const exchange = exchanges[i.market]
  if (!exchange || i.symbol !== i.ticker + '.' + exchange)
    throw new QuoteError('Verifica mercato e simbolo EODHD.')
  const lookup = new URL('https://eodhd.com/api/search/' + encodeURIComponent(i.isin))
  lookup.search = new URLSearchParams({ api_token: key, fmt: 'json', limit: '100' }).toString()
  const listings = matches.parse(await request(lookup, get))
  if (
    !listings.some(
      (l) => l.Code === i.ticker && l.Exchange === exchange && l.ISIN === i.isin && l.Currency === 'EUR',
    )
  )
    throw new QuoteError('Nessuna corrispondenza per ISIN, ticker, mercato e valuta EUR.')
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
type Price = { date: string; close: number }
const failed = 'Dati non verificabili. Controlla chiave, piano, simbolo e mercato in EUR.'
const keyName = (i: Instrument) => (i.provider === 'twelve' ? 'TWELVE_DATA_API_KEY' : 'EODHD_API_TOKEN')
const cost = (i: Instrument) => (i.provider === 'eodhd' ? 2 : 1)

export async function readSeries(i: Instrument, through: string, key: string, get: typeof fetch) {
  // Use the same rolling year for tests and imports so they can share the validated data.
  const from = offsetDays(through, -363)
  const rows = await download(i, from, through, key, get)
  const valid = rows.filter((r) => r.date >= from && r.date <= through && Math.round(r.close * 1e6) > 0)
  if (!valid.length) throw new QuoteError('Nessuna chiusura disponibile nel periodo richiesto.')
  return valid
}

export function quoteService(sql: DatabaseSync) {
  const quota = quoteQuota(sql)
  const cache = new Map<string, { expires: number; rows: Price[] }>()
  const cooldown = new Map<string, number>()
  const identity = (i: Instrument, through: string) =>
    [i.provider, i.isin, i.ticker, i.market, i.symbol, through].join(':')
  function plan(data: Data, i: Instrument, through: string) {
    const now = Date.now()
    const id = identity(i, through)
    const saved = cache.get(id)
    const cached = !!saved && saved.expires > now
    const calls = cached ? 0 : cost(i)
    const usage = quota.status(i.provider, now)
    const instant = new Date(now)
    const clock = romeClock(instant)
    const reserve =
      clock.day === instant.toISOString().slice(0, 10) && clock.day !== clock.through
        ? (data.invest?.instruments ?? []).filter((x) => x.provider === i.provider).length * cost(i)
        : 0
    let reason = ''
    if (!process.env[keyName(i)]?.trim()) reason = 'Configura ' + keyName(i) + ' sul server.'
    else if (!cached) {
      if (i.provider === 'twelve' && i.symbol !== i.ticker)
        reason = 'Il simbolo Twelve Data deve coincidere con il ticker.'
      else if (usage.remaining < calls) reason = 'Limite giornaliero raggiunto. Ripristino alle 00:00 UTC.'
      else if (usage.remaining < calls + reserve) reason = 'Chiamate riservate all’aggiornamento delle 22.'
      else if (usage.minute < calls)
        reason = 'Il limite al minuto configurato è troppo basso per questo strumento.'
      else if ((cooldown.get(i.provider) ?? 0) > now)
        reason = 'Limite del fornitore raggiunto. Riprova più tardi.'
      else if (usage.minuteLeft < calls) reason = 'Limite al minuto raggiunto. Riprova tra un minuto.'
      else if ((cooldown.get(id) ?? 0) > now) reason = 'Ultimo tentativo fallito. Riprova tra un minuto.'
    }
    return {
      id: i.id,
      symbol: i.symbol,
      market: i.market,
      provider: i.provider,
      calls,
      reserve,
      cached,
      reason,
      ...usage,
    }
  }
  function options(data: Data) {
    const { through } = romeClock()
    return (data.invest?.instruments ?? [])
      .filter((i) => i.provider !== 'manual')
      .map((i) => plan(data, i, through))
  }
  async function read(i: Instrument, through: string, check: ReturnType<typeof plan>, count?: () => void) {
    if (check.reason) throw new QuoteError(check.reason)
    const id = identity(i, through)
    if (check.cached) return cache.get(id)!.rows
    const now = Date.now()
    for (const [k, v] of cache) if (v.expires <= now) cache.delete(k)
    for (const [k, v] of cooldown) if (v <= now) cooldown.delete(k)
    try {
      const rows = await readSeries(i, through, process.env[keyName(i)]!.trim(), (url, init) => {
        quota.record(i.provider)
        count?.()
        return fetch(url, init)
      })
      cache.set(id, { rows, expires: Date.now() + 900000 })
      return rows
    } catch (e) {
      cooldown.set(e instanceof ProviderLimit ? i.provider : id, Date.now() + 60000)
      throw e instanceof QuoteError ? e : new QuoteError(failed)
    }
  }
  async function test(data: Data, i: Instrument, cachedOnly = false) {
    let calls = 0
    try {
      const { through } = romeClock()
      const check = plan(data, i, through)
      if (cachedOnly && !check.cached) throw new QuoteError('Risultato scaduto. Verifica il costo e riprova.')
      const rows = await read(i, through, check, () => calls++)
      const latest = rows.reduce((a, b) => (a.date >= b.date ? a : b))
      return { calls, date: latest.date, price: Math.round(latest.close * 1e6) / 1e6 }
    } catch (e) {
      return { calls, error: e instanceof QuoteError ? e.message : failed }
    }
  }
  async function refresh(data: Data, through: string, only?: Set<string>) {
    const retry = new Set<string>()
    const result = await collectPrices(
      data,
      async (i) => {
        const check = plan(data, i, through)
        if (
          check.calls > check.minuteLeft &&
          check.calls <= check.minute &&
          check.remaining >= check.calls + check.reserve
        )
          retry.add(i.id)
        return read(i, through, check)
      },
      only,
    )
    return { ...result, retry }
  }
  return { options, test, refresh }
}

export async function collectPrices(
  data: Data,
  read: (i: Instrument) => Promise<Price[]>,
  only?: Set<string>,
) {
  const inv = data.invest
  const quotes: Quote[] = []
  const messages: string[] = []
  const closed = data.closings?.at(-1)?.month ?? ''
  for (const i of inv?.instruments ?? []) {
    if (i.provider === 'manual' || (only && !only.has(i.id))) continue
    const existing = new Set(inv!.quotes.filter((q) => q.instrument === i.id).map((q) => q.date))
    try {
      const rows = await read(i)
      const before = quotes.length
      for (const row of rows) {
        const d = row.date
        if (d.slice(0, 7) <= closed || existing.has(d)) continue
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
    } catch (e) {
      messages.push(i.ticker + ' · ' + (e instanceof QuoteError ? e.message : failed))
    }
  }
  if (!messages.length) messages.push('Seleziona un fornitore in Strumenti per attivare gli aggiornamenti.')
  return { quotes, messages }
}
