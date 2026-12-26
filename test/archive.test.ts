import { test, expect } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { server } from '../src/server'
import { blank } from '../src/data'
import { backupFile, backupData } from '../src/backup'
import { closing } from '../src/closing'
import { indicators } from '../src/indicators'
import type { Data } from '../src/types'
const start = '2023-01-01'
function sample(): Data {
  const d = blank()
  d.accounts = [{ id: 'bank', name: 'Banca', start, value: 20000 }]
  d.moves = [
    {
      id: 'income',
      name: 'Stipendio',
      account: 'bank',
      category: 'Stipendio',
      start,
      value: 10000,
      frequency: 'monthly',
    },
    {
      id: 'rent',
      name: 'Spesa fissa',
      account: 'bank',
      start,
      value: -4000,
      frequency: 'monthly',
      category: 'Casa',
      cost: 'fixed',
    },
  ]
  return d
}
test('legacy migration, recovery through restart, retention, invalid backup and stale writes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cashflow-migrate-'))
  const old = new DatabaseSync(join(dir, 'cashflow.sqlite'))
  old.exec(
    'CREATE TABLE budget (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL); PRAGMA user_version=1',
  )
  const d = sample()
  d.closings = [closing(d, '2024-01')]
  old.prepare('INSERT INTO budget VALUES(1,1,?)').run(JSON.stringify(d))
  old.close()
  const path = join(dir, 'backups')
  mkdirSync(path)
  for (let i = 1; i <= 31; i++)
    writeFileSync(
      join(path, 'daily-2019-01-' + String(i).padStart(2, '0') + '.json'),
      JSON.stringify(backupFile(d)),
    )
  const a = await server(dir, false)
  try {
    const names = readdirSync(path)
    expect(names.filter((n) => n.startsWith('daily-'))).toHaveLength(30)
    expect(
      backupData(
        JSON.parse(
          readFileSync(
            join(
              path,
              names.find((n) => n.startsWith('migration'))!,
            ),
            'utf8',
          ),
        ),
      ),
    ).toEqual(d)
    const send = (version: number, data: Data) =>
      a.inject({ method: 'PUT', url: '/api', payload: { version, data } })
    expect((await send(1, blank())).statusCode).toBe(400)
    expect(
      (
        await send(1, {
          ...d,
          goals: [{ id: 'g', name: 'Gita', date: '2027-01-01', target: 10000, saved: 200 }],
        })
      ).statusCode,
    ).toBe(200)
    expect((await send(1, d)).statusCode).toBe(409)
    expect((await send(2, d)).statusCode).toBe(200)
    const history = (await a.inject('/api/maintenance')).json().history
    expect(history).toHaveLength(2)
    expect(history[0]).toMatchObject({ trash: 1, sections: ['Obiettivi'] })
    for (let i = 3; i < 34; i++) expect((await send(i, d)).statusCode).toBe(200)
    expect((await a.inject('/api/maintenance')).json().history).toHaveLength(30)
    expect((await a.inject('/api/maintenance/1')).statusCode).toBe(404)
  } finally {
    await a.close()
  }
  const b = await server(dir, false)
  try {
    expect((await b.inject('/api/maintenance/33')).json()).toEqual(d)
    expect((await b.inject('/api')).json().version).toBe(34)
    const latest = readdirSync(path)
      .filter((x) => x.startsWith('daily-'))
      .at(-1)!
    writeFileSync(join(path, latest), 'invalid')
    expect((await b.inject('/api/maintenance/' + latest)).statusCode).toBe(422)
    expect((await b.inject({ url: '/api/maintenance/check', method: 'POST' })).json().issue).toBeTruthy()
    expect((await b.inject('/api')).json().data).toEqual(d)
  } finally {
    await b.close()
  }
})
test('raw backup compatibility, unsupported wrapper rejected', () => {
  expect(backupData(blank())).toEqual(blank())
  expect(() => backupData({ ...backupFile(blank()), schemaVersion: 2 })).toThrow()
})
test('yearly actuals ignore planned expenses and transfers, count refunds and leap day', () => {
  const d = sample()
  d.accounts.push({ ...d.accounts[0], id: 'reserve' })
  d.moves.push(
    {
      id: 'refund',
      kind: 'refund',
      category: 'Casa',
      name: 'Rimborso',
      start: '2024-02-29',
      value: 100,
      account: 'bank',
    },
    {
      id: 'plan',
      category: 'Casa',
      name: 'Preventivo',
      start: '2024-02-10',
      value: -45000,
      status: 'planned',
      account: 'bank',
    },
    {
      id: 'transfer',
      kind: 'transfer',
      category: '',
      name: 'Giroconto',
      start: '2024-02-18',
      value: -5000,
      account: 'bank',
      to: 'reserve',
    },
  )
  const r = indicators(d, '2024-02-29')
  expect(r.yearly.spent).toBe(47900)
  expect(r.yearly.earned).toBe(120000)
  expect(r.perDay).toBe(131)
  expect(r.averages[0]).toBe(4000)
  expect(r.weekdays.reduce((a, b) => a + b, 0)).toBe(47900)
  expect(r.personal).toBe(0)
})
test('checks only published Edge jobs, skipping documentation-only builds', async () => {
  const { vi } = await import('vitest')
  const app = await server(mkdtempSync(join(tmpdir(), 'cashflow-updates-')), false)
  try {
    const get = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          workflow_runs: [
            { id: 2, head_sha: 'a'.repeat(40) },
            { id: 1, head_sha: 'b'.repeat(40) },
          ],
        }),
      )
      .mockResolvedValueOnce(Response.json({ jobs: [] }))
      .mockResolvedValueOnce(
        Response.json({ jobs: [{ name: 'images / Publish image to GHCR', conclusion: 'success' }] }),
      )
    vi.stubEnv('CASHFLOW_VERSION', '0.0.0-dev')
    vi.stubGlobal('fetch', get)
    const result = await app.inject({ url: '/api/maintenance/update', method: 'POST' })
    expect(result.json()).toEqual({ latest: 'b'.repeat(40), stable: false })
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    await app.close()
  }
})
