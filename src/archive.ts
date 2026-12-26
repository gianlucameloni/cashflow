import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  existsSync,
} from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { FastifyInstance } from 'fastify'
import { changes, deleted } from './changes.js'
import { schema, validate } from './schema.js'
import { blank } from './data.js'
import { checkClosingUpdate } from './closing.js'
import { backupData, backupFile } from './backup.js'
import type { Data } from './types.js'
import { romeClock } from './quotes.js'

export const revisionSQL = `
CREATE TABLE revisions(version INTEGER PRIMARY KEY, created TEXT NOT NULL, data TEXT NOT NULL, summary TEXT NOT NULL);
CREATE TRIGGER keep_revision BEFORE UPDATE ON budget BEGIN
 INSERT INTO revisions VALUES(OLD.version,strftime('%Y-%m-%dT%H:%M:%fZ','now'),OLD.data,describe_change(OLD.data,NEW.data));
 DELETE FROM revisions WHERE version <= OLD.version - 30;
END`
function read(sql: DatabaseSync) {
  const row = sql.prepare('SELECT data FROM budget WHERE id=1').get()
  if (!row) throw Error('Registro assente')
  return JSON.parse(String(row.data)) as Data
}
function checked(input: unknown) {
  const d = schema.parse(backupData(input))
  validate(d)
  checkClosingUpdate(blank(), d)
  return d
}
function write(path: string, data: Data) {
  const json = JSON.stringify(backupFile(data))
  checked(JSON.parse(json))
  writeFileSync(path + '.tmp', json, { mode: 0o600, flush: true })
  renameSync(path + '.tmp', path)
}
export function preMigration(sql: DatabaseSync, dir: string, revision: number) {
  const path = join(dir, 'backups')
  mkdirSync(path, { recursive: true, mode: 0o700 })
  const prefix = join(path, 'migration-' + revision + '-' + Date.now())
  sql.prepare('VACUUM INTO ?').run(prefix + '.sqlite')
  write(prefix + '.json', read(sql))
}
export function installArchive(app: FastifyInstance, sql: DatabaseSync, dir: string) {
  sql.function('describe_change', (before, after) => {
    const a = JSON.parse(String(before)),
      b = JSON.parse(String(after))
    return JSON.stringify({ sections: changes(a, b), trash: deleted(a, b).length })
  })
  const path = join(dir, 'backups')
  const keep = Number(process.env.CASHFLOW_BACKUP_DAYS || 30)
  if (!Number.isInteger(keep) || keep < 1 || keep > 3650)
    throw Error('CASHFLOW_BACKUP_DAYS deve essere compreso tra 1 e 3650')
  mkdirSync(path, { recursive: true, mode: 0o700 })
  const list = () =>
    readdirSync(path, { withFileTypes: true })
      .filter((f) => f.isFile() && /^(daily-\d{4}-\d{2}-\d{2}|migration-\d+-\d+)\.json$/.test(f.name))
      .map((f) => f.name)
      .sort()
      .reverse()
  let lastCheck = '',
    issue = ''
  function check() {
    try {
      if (sql.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw Error()
      const data = checked(read(sql))
      const file = join(path, 'daily-' + romeClock().day + '.json')
      if (!existsSync(file)) write(file, data)
      else checked(JSON.parse(readFileSync(file, 'utf8')))
      for (const name of list()
        .filter((n) => n.startsWith('daily-'))
        .slice(keep))
        unlinkSync(join(path, name))
      issue = ''
    } catch {
      issue = 'Verifica fallita. Controlla spazio, permessi, database e copia giornaliera.'
    }
    lastCheck = new Date().toISOString()
  }
  check()
  const interval = setInterval(check, 3600000)
  interval.unref()
  app.addHook('onClose', async () => {
    clearInterval(interval)
  })
  app.get('/api/maintenance', async () => {
    const version = process.env.CASHFLOW_VERSION || '0.0.0-dev'
    const commit = process.env.CASHFLOW_COMMIT || 'local'
    const channel = commit === 'local' ? 'Locale' : version.includes('-dev') ? 'Edge' : 'Stable'
    return {
      version,
      commit,
      channel,
      keep,
      lastCheck,
      issue,
      files: list(),
      history: sql
        .prepare('SELECT version,created,summary FROM revisions ORDER BY version DESC')
        .all()
        .map((row) => ({ ...row, ...JSON.parse(String(row.summary)) })),
    }
  })
  app.post('/api/maintenance/check', async () => {
    check()
    return { issue, lastCheck }
  })
  app.get<{ Params: { key: string } }>('/api/maintenance/:key', async (req, reply) => {
    const key = req.params.key
    try {
      if (list().includes(key)) return checked(JSON.parse(readFileSync(join(path, key), 'utf8')))
      if (/^\d+$/.test(key)) {
        const row = sql.prepare('SELECT data FROM revisions WHERE version=?').get(Number(key))
        if (row) return checked(JSON.parse(String(row.data)))
      }
    } catch {
      return reply.code(422).send({ message: 'Copia non valida o incompatibile.' })
    }
    return reply.code(404).send({ message: 'Copia non disponibile.' })
  })
  app.post('/api/maintenance/update', async (_, reply) => {
    try {
      const version = process.env.CASHFLOW_VERSION || '0.0.0-dev'
      const stable = !version.includes('-dev')
      const signal = AbortSignal.timeout(10000)
      const request = async (path: string) => {
        const response = await fetch('https://api.github.com/repos/gianlucameloni/cashflow/' + path, {
          signal,
        })
        if (!response.ok) throw Error()
        return response.json()
      }
      if (stable) {
        const { tag_name } = await request('releases/latest')
        if (/^v?\d+\.\d+\.\d+$/.test(tag_name)) return { latest: tag_name, stable }
      } else {
        const { workflow_runs } = await request(
          'actions/workflows/edge.yml/runs?branch=main&status=success&per_page=5',
        )
        for (const run of workflow_runs) {
          if (!Number.isSafeInteger(run.id) || !/^[a-f0-9]{40}$/.test(run.head_sha)) continue
          const { jobs } = await request('actions/runs/' + run.id + '/jobs')
          if (
            jobs.some(
              (job: { name: string; conclusion: string }) =>
                job.name.endsWith('Publish image to GHCR') && job.conclusion === 'success',
            )
          )
            return { latest: run.head_sha, stable }
        }
      }
      throw Error()
    } catch {
      return reply.code(502).send({ message: 'Informazioni non disponibili su GitHub.' })
    }
  })
}
