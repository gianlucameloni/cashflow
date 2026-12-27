import { createHash } from 'node:crypto'
import { binding, listingLabel, type Identity, type Listing, type Source } from './listings.js'
import { code } from './investSchema.js'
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
const exchanges: Record<string, string> = {
  MI: 'XMIL',
  XETRA: 'XETR',
  AS: 'XAMS',
  PA: 'XPAR',
  BR: 'XBRU',
  F: 'XFRA',
  MC: 'XMAD',
  LS: 'XLIS',
  LSE: 'XLON',
  SW: 'XSWX',
  VI: 'XWBO',
}
const catalog = z.object({
  data: z.array(
    z.object({
      symbol: z.string(),
      mic_code: z.string().nullish(),
      currency: z.string().nullish(),
      isin: z.string().nullish(),
    }),
  ),
})

async function lookup(i: Identity, key: string, get: typeof fetch) {
  const found = new Map<string, Listing>()
  function add(symbol: string, quoteMarket: string) {
    if (code.safeParse(symbol).success && code.safeParse(quoteMarket).success)
      found.set(JSON.stringify([symbol, quoteMarket]), { symbol, quoteMarket })
  }
  if (i.provider === 'twelve') {
    const url = new URL('https://api.twelvedata.com/etfs')
    url.search = new URLSearchParams({ isin: i.isin, apikey: key }).toString()
    const result = await request(url, get)
    if (result?.code === 429) throw new ProviderLimit()
    // The ISIN filter is available even when the response omits the optional ISIN field.
    for (const l of catalog.parse(result).data)
      if (l.currency === 'EUR' && l.mic_code && (!l.isin || l.isin === i.isin)) add(l.symbol, l.mic_code)
  } else {
    const url = new URL('https://eodhd.com/api/search/' + encodeURIComponent(i.isin))
    url.search = new URLSearchParams({ api_token: key, fmt: 'json', limit: '100' }).toString()
    for (const l of matches.parse(await request(url, get))) {
      if (l.ISIN !== i.isin || l.Currency !== 'EUR' || !l.Code || !l.Exchange) continue
      add(
        l.Code + '.' + l.Exchange,
        Object.hasOwn(exchanges, l.Exchange) ? exchanges[l.Exchange] : l.Exchange,
      )
    }
  }
  return [...found.values()]
}

function checkListing(i: Source, listings: Listing[]) {
  const venue = i.quoteMarket ?? i.market
  if (!listings.length)
    throw new QuoteError(
      'Nessuna quotazione in euro per questo ISIN. Verifica il codice o scegli la fonte manuale.',
    )
  if (!listings.some((l) => l.symbol === i.symbol && l.quoteMarket === venue))
    throw new QuoteError(
      'Il fornitore non conferma ' +
        i.symbol +
        ' su ' +
        venue +
        ' in euro per questo ISIN. Cerca una sede disponibile in Strumenti.',
    )
}

async function download(i: Source, from: string, to: string, key: string, get: typeof fetch) {
  if (i.provider === 'twelve') {
    const url = new URL('https://api.twelvedata.com/time_series')
    url.search = new URLSearchParams({
      symbol: i.symbol,
      mic_code: i.quoteMarket ?? i.market,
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
    if (meta.mic_code !== (i.quoteMarket ?? i.market) || meta.symbol !== i.symbol) throw Error()
    return values.map((v) => ({ date: v.datetime, close: v.close }))
  }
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
const keyName = (i: Identity) => (i.provider === 'twelve' ? 'TWELVE_DATA_API_KEY' : 'EODHD_API_TOKEN')

function needsLookup(i: Source) {
  if (i.quoteMarket) return true
  // Existing records used the execution ticker and market as the only possible source.
  if (i.provider === 'twelve') {
    if (i.symbol !== i.ticker) throw new QuoteError('Il simbolo Twelve Data deve coincidere con il ticker.')
    return false
  }
  if (
    !Object.entries(exchanges).some(
      ([suffix, mic]) => mic === i.market && i.symbol === i.ticker + '.' + suffix,
    )
  )
    throw new QuoteError('Verifica mercato e simbolo EODHD in Strumenti.')
  return true
}

export async function readSeries(
  i: Source,
  through: string,
  key: string,
  get: typeof fetch,
  confirmed = false,
) {
  if (!confirmed && needsLookup(i)) checkListing(i, await lookup(i, key, get))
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
  const directories = new Map<string, { expires: number; listings: Listing[] }>()
  const directoryId = (i: Identity) => i.provider + ':' + i.isin
  const identity = (i: Source, through: string) => binding(i) + through
  const fingerprint = (i: Source) => createHash('sha256').update(binding(i)).digest('hex')
  const lifetime = 30 * 86400000
  const verifiedAt = sql.prepare('SELECT verified FROM quote_checks WHERE binding=?')
  const remember = sql.prepare('INSERT OR REPLACE INTO quote_checks VALUES (?,?)')
  const expire = sql.prepare('DELETE FROM quote_checks WHERE verified <= ?')
  function confirmed(i: Source, now = Date.now()) {
    return !!i.quoteMarket && Number(verifiedAt.get(fingerprint(i))?.verified) > now - lifetime
  }
  function checkChanges(before: Data, after: Data) {
    const saved = new Map(before.invest?.instruments.map((i) => [i.id, binding(i)]))
    for (const i of after.invest?.instruments ?? []) {
      if (i.provider === 'manual' || saved.get(i.id) === binding(i)) continue
      if (!confirmed(i))
        throw Error('Cerca e testa la quotazione di ' + i.ticker + ' in Strumenti prima di salvare.')
    }
  }
  function cost(i: Source, now: number) {
    if (!i.quoteMarket) return i.provider === 'eodhd' ? 2 : 1
    return confirmed(i, now) ? 1 : 2
  }
  function allowance(data: Data, i: Identity, id: string, calls: number) {
    const now = Date.now()
    const usage = quota.status(i.provider, now)
    const instant = new Date(now)
    const clock = romeClock(instant)
    const reserve =
      clock.day === instant.toISOString().slice(0, 10) && clock.day !== clock.through
        ? (data.invest?.instruments ?? [])
            .filter((x) => x.provider === i.provider)
            .reduce((n, x) => n + cost(x, Date.parse(clock.day + 'T21:00:00Z')), 0)
        : 0
    let reason = ''
    if (!process.env[keyName(i)]?.trim()) reason = 'Configura ' + keyName(i) + ' sul server.'
    else if (calls) {
      if (usage.remaining < calls) reason = 'Limite giornaliero raggiunto. Ripristino alle 00:00 UTC.'
      else if (usage.remaining < calls + reserve) reason = 'Chiamate riservate all’aggiornamento delle 22.'
      else if (usage.minute < calls)
        reason = 'Il limite al minuto configurato è troppo basso per questo strumento.'
      else if ((cooldown.get(i.provider) ?? 0) > now)
        reason = 'Limite del fornitore raggiunto. Riprova più tardi.'
      else if (usage.minuteLeft < calls) reason = 'Limite al minuto raggiunto. Riprova tra un minuto.'
      else if ((cooldown.get(id) ?? 0) > now) reason = 'Ultimo tentativo fallito. Riprova tra un minuto.'
    }
    return { calls, reserve, reason, ...usage }
  }
  function plan(data: Data, i: Source, through: string, fromSearch = false) {
    const now = Date.now()
    const id = identity(i, through)
    const cached = (cache.get(id)?.expires ?? 0) > now
    const trusted = fromSearch || confirmed(i, now)
    const calls = cached ? 0 : trusted ? 1 : cost(i, now)
    return { cached, trusted, fromSearch, ...allowance(data, i, id, calls) }
  }
  function options(data: Data) {
    const { through } = romeClock()
    return (data.invest?.instruments ?? [])
      .filter((i) => i.provider !== 'manual')
      .map((i) => ({
        id: i.id,
        symbol: i.symbol,
        market: i.quoteMarket ?? i.market,
        provider: i.provider,
        holding: i.quoteMarket ? i.ticker + ' · ' + i.market : undefined,
        listing: listingLabel(i),
        ...plan(data, i, through),
      }))
  }
  function metered(i: Identity, count?: () => void): typeof fetch {
    return (url, init) => {
      quota.record(i.provider)
      count?.()
      return fetch(url, init)
    }
  }
  function failure(i: Identity, id: string, e: unknown) {
    cooldown.set(e instanceof ProviderLimit ? i.provider : id, Date.now() + 60000)
    return e instanceof QuoteError ? e : new QuoteError(failed)
  }
  function prune() {
    const now = Date.now()
    for (const [k, v] of directories) if (v.expires <= now) directories.delete(k)
    for (const [k, v] of cache) if (v.expires <= now) cache.delete(k)
    for (const [k, v] of cooldown) if (v <= now) cooldown.delete(k)
  }
  async function read(i: Source, through: string, check: ReturnType<typeof plan>, count?: () => void) {
    if (check.reason) throw new QuoteError(check.reason)
    const id = identity(i, through)
    if (check.cached) return cache.get(id)!.rows
    prune()
    try {
      const rows = await readSeries(
        i,
        through,
        process.env[keyName(i)]!.trim(),
        metered(i, count),
        check.trusted,
      )
      if (i.quoteMarket && (check.fromSearch || !check.trusted)) {
        expire.run(Date.now() - lifetime)
        remember.run(fingerprint(i), Date.now())
      }
      cache.set(id, { rows, expires: Date.now() + 900000 })
      return rows
    } catch (e) {
      throw failure(i, id, e)
    }
  }
  async function preview(data: Data, i: Source, cachedOnly: boolean, fromSearch: boolean) {
    let calls = 0
    try {
      const { through } = romeClock()
      const check = plan(data, i, through, fromSearch)
      if (cachedOnly && !check.cached) throw new QuoteError('Risultato scaduto. Verifica il costo e riprova.')
      const rows = await read(i, through, check, () => calls++)
      const latest = rows.reduce((a, b) => (a.date >= b.date ? a : b))
      return { calls, date: latest.date, price: Math.round(latest.close * 1e6) / 1e6 }
    } catch (e) {
      return { calls, error: e instanceof QuoteError ? e.message : failed }
    }
  }
  function test(data: Data, i: Instrument, cachedOnly = false) {
    return preview(data, i, cachedOnly, false)
  }
  async function discover(data: Data, i: Identity, listing?: Listing) {
    prune()
    const id = directoryId(i)
    const saved = directories.get(id)
    let calls = 0
    const status = () => quota.status(i.provider)
    if (listing) {
      if (!saved)
        return { calls, error: 'Ricerca scaduta. Cerca di nuovo le quotazioni disponibili.', ...status() }
      const source = { ...i, ...listing }
      try {
        checkListing(source, saved.listings)
      } catch (e) {
        return { calls, error: (e as QuoteError).message, ...status() }
      }
      return { ...(await preview(data, source, false, true)), ...status() }
    }
    const { reason } = allowance(data, i, id, saved ? 0 : 1)
    if (reason) return { calls, error: reason, ...status() }
    try {
      const listings =
        saved?.listings ??
        (await lookup(
          i,
          process.env[keyName(i)]!.trim(),
          metered(i, () => calls++),
        ))
      if (!saved) directories.set(id, { listings, expires: Date.now() + 900000 })
      const rank = (l: Listing) => Number(l.quoteMarket !== i.market)
      return {
        calls,
        listings: [...listings].sort((a, b) => rank(a) - rank(b) || a.symbol.localeCompare(b.symbol)),
        ...status(),
      }
    } catch (e) {
      return { calls, error: failure(i, id, e).message, ...status() }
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
  return { options, test, refresh, discover, checkChanges }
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
          source:
            (i.provider === 'twelve' ? 'Twelve Data' : 'EODHD') +
            (i.quoteMarket ? ' · ' + listingLabel(i) : ''),
        })
        existing.add(d)
      }
      messages.push(i.ticker + ' · Nuove chiusure: ' + (quotes.length - before))
    } catch (e) {
      messages.push(i.ticker + ' · ' + (e instanceof QuoteError ? e.message : failed))
    }
  }
  return { quotes, messages }
}
