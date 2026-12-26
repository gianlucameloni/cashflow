import { test, expect, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { demo } from '../src/demo'
import { collectPrices, romeClock } from '../src/quotes'
import { server } from '../src/server'
import { closing } from '../src/closing'
import { today } from '../src/ledger'
import { offsetDays } from '../src/analytics'

function example() {
  const d = demo('2024-12')
  d.invest!.instruments[0].provider = 'twelve'
  d.closings = [closing(d, '2024-10')]
  return d
}
const env = { TWELVE_DATA_API_KEY: 'synthetic' }
const meta = { currency: 'EUR', mic_code: 'XMIL', symbol: 'SWDA' }
const mock = (data: unknown) => vi.fn(async () => Response.json(data))
test('Rome clock waits for 22:00 in both seasons', () => {
  expect(romeClock(new Date('2024-06-05T19:58Z')).through).toBe('2024-06-04')
  expect(romeClock(new Date('2024-12-05T21:00Z')).through).toBe('2024-12-05')
})
test('only EUR closes on the requested exchange, no overwritten prices or closed months', async () => {
  const data = example()
  const values = ['2024-10-28', '2024-12-01', '2024-12-03', '2024-12-03', '2024-12-05'].map((datetime) => ({
    datetime,
    close: '101.50',
  }))
  const get = mock({ meta, values })
  const result = await collectPrices(data, '2024-12-04', env, get)
  expect(result.quotes).toEqual([
    { instrument: 'swda', date: '2024-12-03', price: 101.5, source: 'Twelve Data' },
  ])
  const url = String(get.mock.calls[0].at(0))
  expect(url).toContain('mic_code=XMIL')
  expect(url).not.toContain('directa')
  for (const patch of [{ currency: 'USD' }, { mic_code: 'XLON' }, { symbol: 'OTHER' }]) {
    expect(
      (await collectPrices(data, '2024-12-04', env, mock({ meta: { ...meta, ...patch }, values }))).quotes,
    ).toHaveLength(0)
  }
  expect(await collectPrices(data, '2024-12-04', env, mock({ message: 'synthetic' }))).toMatchObject({
    quotes: [],
  })
})
test('EODHD verifies the EUR listing by ISIN before requesting closes', async () => {
  const d = example()
  Object.assign(d.invest!.instruments[0], { provider: 'eodhd', symbol: 'SWDA.MI' })
  const get = mock([{ date: '2024-12-03', close: 121, adjusted_close: 99 }])
  get.mockResolvedValueOnce(
    Response.json([{ Code: 'SWDA', Exchange: 'MI', Currency: 'EUR', ISIN: 'IE00B4L5Y983' }]),
  )
  const r = await collectPrices(d, '2024-12-04', { EODHD_API_TOKEN: 'synthetic' }, get)
  expect(r.quotes[0].price).toBe(121)
  expect(get).toHaveBeenCalledTimes(2)
})
test('sync persists once, rejects stale writes and never returns keys', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'invest-'))
  const app = await server(dir, false)
  try {
    const d = example()
    d.closings = []
    d.invest!.quotes = []
    vi.stubEnv('TWELVE_DATA_API_KEY', 'fake-private-token')
    vi.stubGlobal('fetch', mock({ meta, values: [{ datetime: offsetDays(today(), -2), close: 132 }] }))
    const put = await app.inject({ method: 'PUT', url: '/api', payload: { version: 0, data: d } })
    expect(put.statusCode).toBe(200)
    const refresh = (version: number) =>
      app.inject({ method: 'POST', url: '/api/quotes', payload: { version } })
    const first = await refresh(1)
    expect(first.body).not.toContain('fake-private-token')
    expect(first.json().snapshot.version).toBe(2)
    expect((await refresh(1)).statusCode).toBe(409)
    expect((await refresh(2)).json().snapshot.version).toBe(2)
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    await app.close()
  }
  const reopened = await server(dir, false)
  expect((await reopened.inject({ url: '/api' })).json().data.invest.quotes[0].price).toBe(132)
  await reopened.close()
})
