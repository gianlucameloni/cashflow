import type { DatabaseSync } from 'node:sqlite'
import type { Instrument } from './invest.js'

export const quotaSQL = `
CREATE TABLE quote_calls(provider TEXT NOT NULL, at_ms INTEGER NOT NULL);
CREATE INDEX quote_calls_time ON quote_calls(provider, at_ms);
`

export class QuoteError extends Error {}

function limit(name: string, fallback: number) {
  const value = Number(process.env[name])
  return Number.isSafeInteger(value) && value > 0 ? value : fallback
}

// Count attempts before network I/O, including failed lookups. Store no token or instrument.
export function quoteQuota(sql: DatabaseSync) {
  const usage = sql.prepare('SELECT count(*) AS used FROM quote_calls WHERE provider = ? AND at_ms >= ?')
  const charge = sql.prepare('INSERT INTO quote_calls VALUES (?, ?)')
  const remove = sql.prepare('DELETE FROM quote_calls WHERE at_ms < ?')
  function status(provider: Instrument['provider'], now = Date.now()) {
    const eod = provider === 'eodhd'
    const prefix = eod ? 'EODHD' : 'TWELVE_DATA'
    const daily = limit(prefix + '_DAILY_LIMIT', eod ? 20 : 800)
    const minute = limit(prefix + '_MINUTE_LIMIT', eod ? 20 : 8)
    const midnight = now - (now % 86400000)
    const used = (from: number) => Number(usage.get(provider, from)!.used)
    return {
      daily,
      minute,
      remaining: Math.max(0, daily - used(midnight)),
      minuteLeft: Math.max(0, minute - used(now - 59999)),
    }
  }
  function record(provider: Instrument['provider']) {
    const now = Date.now()
    const { remaining, minuteLeft } = status(provider, now)
    if (!remaining || !minuteLeft) throw new QuoteError('Limite locale raggiunto.')
    remove.run(now - 86400000)
    charge.run(provider, now)
  }
  return { status, record }
}

export const checksSQL = `
CREATE TABLE quote_checks(binding TEXT PRIMARY KEY, verified INTEGER NOT NULL);
`
