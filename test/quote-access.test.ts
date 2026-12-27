import { afterEach, expect, test, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { server } from '../src/server'
import { demo } from '../src/demo'
import { quotaSQL, checksSQL } from '../src/quoteQuota'
import { quoteService, romeClock } from '../src/quotes'
import { offsetDays } from '../src/analytics'
import { revisionSQL } from '../src/archive'

const listing = [{ Code: 'SWDA', Exchange: 'MI', Currency: 'EUR', ISIN: 'IE00B4L5Y983' }]
function setup() {
  const d = demo('2024-12')
  const i = d.invest!.instruments[0]
  Object.assign(i, { provider: 'eodhd', symbol: 'SWDA.MI' })
  d.invest!.quotes = []
  vi.stubEnv('EODHD_API_TOKEN', 'private-test-value')
  const get = vi.fn(async (url: URL) =>
    Response.json(
      url.pathname.includes('search')
        ? listing
        : [
            { date: romeClock().through, close: 102.3456 },
            { date: offsetDays(romeClock().through, -3), close: 101 },
            { date: offsetDays(romeClock().through, 1), close: 999 },
          ],
    ),
  )
  vi.stubGlobal('fetch', get)
  return { d, i, get }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

test('migration, persisted attempts and read-only quote test shared with real sync', async () => {
  const { d, i, get } = setup()
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-prices-'))
  const db = new DatabaseSync(join(dir, 'cashflow.sqlite'))
  db.exec(
    'CREATE TABLE budget (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL);' +
      revisionSQL +
      '; PRAGMA user_version=2',
  )
  db.prepare('INSERT INTO budget VALUES(1,1,?)').run(JSON.stringify(d))
  db.close()
  let app = await server(dir, false)
  const probe = (version = 1, instrument = i.id) =>
    app.inject({ method: 'POST', url: '/api/quotes/test', payload: { version, instrument } })
  try {
    expect((await probe(0)).statusCode).toBe(409)
    expect((await probe(1, 'unknown')).statusCode).toBe(400)
    expect(get).not.toHaveBeenCalled()
    const result = await probe()
    expect(result.body).not.toContain('private-test-value')
    expect(result.json()).toMatchObject({
      result: { price: 102.3456, date: romeClock().through, calls: 2 },
      options: [{ remaining: 18, cached: true }],
    })
    expect((await probe()).json().result.calls).toBe(0)
    expect((await app.inject({ url: '/api' })).json()).toEqual({
      id: 1,
      version: 1,
      data: JSON.parse(JSON.stringify(d)),
    })
    const update = await app.inject({ method: 'POST', url: '/api/quotes', payload: { version: 1 } })
    expect(update.json().snapshot.version).toBe(2)
    expect(update.json().snapshot.data.invest.quotes).toHaveLength(2)
    expect(get).toHaveBeenCalledTimes(2)
    await app.close()
    app = await server(dir, false)
    expect((await app.inject({ url: '/api/quotes' })).json().options[0]).toMatchObject({
      remaining: 18,
      cached: false,
    })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

function clock() {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-20T14:00:00Z'))
  const sql = new DatabaseSync(':memory:')
  sql.exec(quotaSQL + checksSQL)
  return { sql, access: quoteService(sql), ...setup() }
}

test('protect the evening run, never silently charge an expired preview and reset at UTC midnight', async () => {
  const { sql, access, d, i, get } = clock()
  try {
    vi.stubEnv('EODHD_DAILY_LIMIT', '4')
    expect((await access.test(d, i)).calls).toBe(2)
    vi.setSystemTime(new Date('2026-03-20T14:16:00Z'))
    expect(await access.test(d, i, true)).toMatchObject({ calls: 0, error: expect.stringMatching(/scaduto/) })
    expect(await access.test(d, i)).toMatchObject({ calls: 0, error: expect.stringMatching(/riservate/) })
    expect((await access.refresh(d, romeClock().through)).quotes).toHaveLength(0)
    vi.setSystemTime(new Date('2026-03-20T21:00:00Z'))
    expect((await access.refresh(d, romeClock().through)).quotes).toHaveLength(2)
    vi.setSystemTime(new Date('2026-03-20T23:59:59Z'))
    expect((await access.test(d, i)).calls).toBe(0)
    expect(get).toHaveBeenCalledTimes(4)
    vi.setSystemTime(new Date('2026-03-21T00:00:00Z'))
    expect(access.options(d)[0].remaining).toBe(4)
  } finally {
    sql.close()
  }
})

test('missing credentials, failed lookup, cooldown and rolling minute quota', async () => {
  const { sql, access, d, i, get } = clock()
  try {
    vi.stubEnv('EODHD_MINUTE_LIMIT', '2')
    vi.stubEnv('EODHD_API_TOKEN', '')
    expect((await access.test(d, i)).calls).toBe(0)
    vi.stubEnv('EODHD_API_TOKEN', 'secret')
    get.mockResolvedValueOnce(Response.json([]))
    expect(await access.test(d, i)).toMatchObject({ calls: 1, error: expect.stringMatching(/ISIN/) })
    expect((await access.test(d, i)).calls).toBe(0)
    expect((await access.refresh(d, romeClock().through)).retry.has(i.id)).toBe(true)
    vi.setSystemTime(Date.now() + 61000)
    get.mockRejectedValueOnce(Error('secret'))
    const error = await access.test(d, i)
    expect(JSON.stringify(error)).not.toContain('secret')
    expect(get).toHaveBeenCalledTimes(2)
  } finally {
    sql.close()
  }
})

test('Twelve Data rejects a provider limit without leaking the response or retrying immediately', async () => {
  const { sql, access, d, i, get } = clock()
  try {
    Object.assign(i, { provider: 'twelve', symbol: 'SWDA' })
    vi.stubEnv('TWELVE_DATA_API_KEY', 'fake')
    get.mockResolvedValueOnce(Response.json({ code: 429, message: 'sensitive' }))
    expect(await access.test(d, i)).toMatchObject({
      calls: 1,
      error: expect.stringMatching(/Limite del fornitore/),
    })
    expect(access.options(d)[0]).toMatchObject({ remaining: 799, minuteLeft: 7 })
    expect((await access.test(d, i)).calls).toBe(0)
    expect(get).toHaveBeenCalledTimes(1)
  } finally {
    sql.close()
  }
})

test('a concurrent test or refresh cannot spend a second allowance', async () => {
  const { d, i, get } = setup()
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-lock-'))
  const app = await server(dir, false)
  let release!: (response: Response) => void
  const lookup = new Promise<Response>((resolve) => {
    release = resolve
  })
  try {
    await app.inject({ method: 'PUT', url: '/api', payload: { version: 0, data: d, restore: true } })
    get.mockImplementationOnce(() => lookup)
    const probe = () =>
      app.inject({ method: 'POST', url: '/api/quotes/test', payload: { version: 1, instrument: i.id } })
    const first = probe().then((r) => r.json())
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    expect((await probe()).statusCode).toBe(409)
    expect(
      (await app.inject({ method: 'POST', url: '/api/quotes', payload: { version: 1 } })).statusCode,
    ).toBe(409)
    release(Response.json(listing))
    expect((await first).result.calls).toBe(2)
    expect(get).toHaveBeenCalledTimes(2)
  } finally {
    release(Response.json([]))
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

const identity = { provider: 'eodhd', isin: 'IE00B4L5Y983', ticker: 'SWDA', market: 'XMIL' } as const
const amsterdam = { symbol: 'IWDA.AS', quoteMarket: 'XAMS' }
const alternative = { ...listing[0], Code: 'IWDA', Exchange: 'AS' }

test('discover and prove one source before saving, preserve execution and reuse a verified test across imports', async () => {
  const { d, i, get } = setup()
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-directory-'))
  let app = await server(dir, false)
  const discover = async (payload: object) =>
    (await app.inject({ method: 'POST', url: '/api/quotes/discover', payload })).json()
  const save = (version = 0) => app.inject({ method: 'PUT', url: '/api', payload: { version, data: d } })
  try {
    expect((await save()).statusCode).toBe(400)
    Object.assign(i, amsterdam)
    expect((await save()).statusCode).toBe(400)
    expect(await discover({ ...identity, listing: amsterdam })).toMatchObject({
      calls: 0,
      error: expect.stringMatching(/scaduta/),
    })
    expect(get).not.toHaveBeenCalled()
    get.mockResolvedValueOnce(
      Response.json([
        alternative,
        { ...alternative, Currency: 'USD', Exchange: 'LSE' },
        ...listing,
        alternative,
        { ...alternative, ISIN: 'IE00B4L5Y984', Exchange: 'XETRA' },
        { ...alternative, ISIN: null, Exchange: 'PA' },
      ]),
    )
    expect(await discover(identity)).toMatchObject({
      listings: [{ symbol: 'SWDA.MI', quoteMarket: 'XMIL' }, amsterdam],
      calls: 1,
    })
    expect(get.mock.calls[0][0].pathname).toBe('/api/search/' + identity.isin)
    expect(await discover(identity)).toMatchObject({ calls: 0 })
    expect(await discover({ ...identity, listing: { ...amsterdam, quoteMarket: 'XMIL' } })).toMatchObject({
      calls: 0,
      error: expect.stringMatching(/non conferma/),
    })
    expect(await discover({ ...identity, listing: amsterdam })).toMatchObject({
      price: 102.3456,
      calls: 1,
      remaining: 18,
    })
    expect(get.mock.calls[1][0].pathname).toBe('/api/eod/IWDA.AS')
    expect(await discover({ ...identity, listing: amsterdam })).toMatchObject({ calls: 0 })
    expect((await app.inject('/api')).json().version).toBe(0)
    for (const change of [
      { ticker: 'OTHER' },
      { market: 'XAMS' },
      { provider: 'twelve' },
      { isin: 'IE00B4L5Y984' },
      { symbol: 'OTHER.AS' },
      { quoteMarket: 'XMIL' },
    ]) {
      Object.assign(i, identity, amsterdam, change)
      expect((await save()).statusCode).toBe(400)
    }
    Object.assign(i, identity, amsterdam)
    const snapshot = (await save()).json()
    expect(snapshot.data.invest.quotes).toEqual([])
    expect(snapshot.data.invest.instruments[0]).toMatchObject({ ...identity, ...amsterdam })
    const update = await app.inject({ method: 'POST', url: '/api/quotes', payload: { version: 1 } })
    expect(update.json().snapshot.data.invest.quotes[0].source).toBe('EODHD · IWDA.AS · Amsterdam (XAMS)')
    expect(get).toHaveBeenCalledTimes(2)
    await app.close()
    app = await server(dir, false)
    const option = (await app.inject('/api/quotes')).json().options[0]
    expect(option).toMatchObject({ cached: false, calls: 1, holding: 'SWDA · XMIL', market: 'XAMS' })
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/quotes/test',
          payload: { instrument: i.id, version: 2 },
        })
      ).json().result.calls,
    ).toBe(1)
    expect(get.mock.calls[2][0].pathname).toBe('/api/eod/IWDA.AS')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('expired searches stop without a charge and a failed periodic identity check never switches exchanges', async () => {
  const { sql, access, d, i, get } = clock()
  try {
    get.mockResolvedValueOnce(Response.json([alternative]))
    await access.discover(d, identity)
    vi.setSystemTime(Date.now() + 900001)
    expect(await access.discover(d, identity, amsterdam)).toMatchObject({
      calls: 0,
      error: expect.stringMatching(/scaduta/),
    })
    get.mockResolvedValueOnce(Response.json([alternative]))
    await access.discover(d, identity)
    await access.discover(d, identity, amsterdam)
    Object.assign(i, amsterdam)
    expect(access.options(d)[0].reserve).toBe(1)
    vi.setSystemTime(Date.now() + 29 * 86400000)
    expect((await access.test(d, i)).calls).toBe(1)
    vi.setSystemTime(Date.now() + 86400000)
    expect(access.options(d)[0]).toMatchObject({ calls: 2, reserve: 2 })
    const result = await access.refresh(d, romeClock().through)
    expect(result.quotes).toEqual([])
    expect(result.messages[0]).toContain('non conferma')
    expect(get.mock.calls.at(-1)![0].pathname).toContain('/search/')
  } finally {
    sql.close()
  }
})

test('Twelve Data uses the ISIN filter, then requires the exact EUR venue and symbol for the daily series', async () => {
  const { sql, access, d, i, get } = clock()
  try {
    vi.stubEnv('TWELVE_DATA_API_KEY', 'fake')
    const draft = { ...identity, provider: 'twelve' as const }
    const selected = { symbol: 'IWDA', quoteMarket: 'XAMS' }
    const meta = { symbol: 'IWDA', mic_code: 'XAMS', currency: 'EUR' }
    const values = [{ datetime: romeClock().through, close: '101.75' }]
    get.mockResolvedValueOnce(
      Response.json({
        data: [
          meta,
          { ...meta, symbol: 'XYZ', isin: 'IE00B4L5Y984' },
          { ...meta, currency: 'USD', mic_code: 'XLON' },
        ],
      }),
    )
    expect(await access.discover(d, draft)).toMatchObject({ calls: 1, listings: [selected] })
    expect(get.mock.calls[0][0].searchParams.get('isin')).toBe(draft.isin)
    Object.assign(i, draft, selected)
    for (const patch of [{ currency: 'USD' }, { mic_code: 'XMIL' }, { symbol: 'SWDA' }]) {
      get.mockResolvedValueOnce(Response.json({ meta: { ...meta, ...patch }, values }))
      expect(await access.discover(d, draft, selected)).toMatchObject({ calls: 1, error: expect.any(String) })
      expect(() => access.checkChanges({ ...d, invest: undefined }, d)).toThrow()
      vi.setSystemTime(Date.now() + 61000)
    }
    get.mockResolvedValueOnce(Response.json({ meta, values }))
    expect(await access.discover(d, draft, selected)).toMatchObject({ price: 101.75, calls: 1 })
    expect(get.mock.calls.at(-1)![0].searchParams.get('mic_code')).toBe('XAMS')
  } finally {
    sql.close()
  }
})

test('discovery and validation respect the evening reservation and do not consume quota for an unknown venue', async () => {
  const { sql, access, d, get } = clock()
  try {
    vi.stubEnv('EODHD_DAILY_LIMIT', '3')
    get.mockResolvedValueOnce(Response.json([alternative]))
    expect(await access.discover(d, identity)).toMatchObject({ calls: 1, remaining: 2 })
    expect(await access.discover(d, identity, amsterdam)).toMatchObject({
      calls: 0,
      error: expect.stringMatching(/riservate/),
    })
    expect(await access.discover(d, { ...identity, isin: 'IE00B4L5Y984' })).toMatchObject({
      calls: 0,
      error: expect.stringMatching(/riservate/),
    })
    expect(get).toHaveBeenCalledTimes(1)
  } finally {
    sql.close()
  }
})
