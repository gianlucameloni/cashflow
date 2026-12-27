import { code, isin } from './investSchema.js'
import { binding } from './listings.js'
import { installArchive, preMigration, revisionSQL } from './archive.js'
import { installAlerts } from './dispatch.js'
import { checksSQL, quotaSQL } from './quoteQuota.js'
import { quoteService, romeClock } from './quotes.js'
import Fastify from 'fastify'
import serve from '@fastify/static'
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'
import { eq } from 'drizzle-orm'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { schema, validate } from './schema.js'
import { checkClosingUpdate } from './closing.js'
import { blank } from './data.js'
import type { Data } from './types.js'

const budget = sqliteTable('budget', {
  id: integer().primaryKey(),
  version: integer().notNull(),
  data: text({ mode: 'json' }).$type<Data>().notNull(),
})
export async function server(dir: string, staticFiles = true) {
  // The HTTP upstream receives the original Host from Caddy. Ignore forwarded
  // headers so a direct client cannot override the allowed hostname.
  const allowedHosts = new Set([
    'localhost',
    '127.0.0.1',
    '[::1]',
    ...(process.env.CASHFLOW_ALLOWED_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  ])
  const app = Fastify({ bodyLimit: 32 * 1024 * 1024 })
  mkdirSync(dir, { recursive: true })
  const sql = new DatabaseSync(resolve(dir, 'cashflow.sqlite'))
  const migrations = [
    'CREATE TABLE budget (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)',
    revisionSQL,
    quotaSQL,
    checksSQL,
  ]
  const revision = Number(sql.prepare('PRAGMA user_version').get()!.user_version)
  if (revision > migrations.length) throw Error('Database più recente di questa versione')
  if (revision > 0 && revision < migrations.length) preMigration(sql, dir, revision)
  for (let i = revision; i < migrations.length; i++)
    sql.exec('BEGIN;' + migrations[i] + '; PRAGMA user_version=' + (i + 1) + '; COMMIT;')
  const db = drizzle(async (query, params, method) => {
    const stmt = sql.prepare(query)
    if (method === 'run') return { rows: [], ...stmt.run(...params) }
    stmt.setReturnArrays(true)
    return { rows: method === 'get' ? stmt.get(...params) : stmt.all(...params) } as { rows: any[] }
  })
  await db.insert(budget).values({ id: 1, version: 0, data: blank() }).onConflictDoNothing()
  app.addHook('onClose', async () => sql.close())
  app.addHook('onRequest', async (req, reply) => {
    reply
      .header('Cache-Control', 'no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
      )
    const host = req.headers.host?.toLowerCase().replace(/:\d+$/, '')
    if (!host || !allowedHosts.has(host)) return reply.code(403).send('Host non autorizzato')
    if (
      req.headers.origin &&
      req.headers.origin !== 'http://' + req.headers.host &&
      req.headers.origin !== 'https://' + req.headers.host
    )
      return reply.code(403).send('Origine non valida')
  })
  if (staticFiles) await app.register(serve, { root: resolve('dist') })
  installArchive(app, sql, dir)
  installAlerts(app, async () => (await db.select().from(budget).get())!.data, staticFiles, dir)
  app.get('/health', async () => ({ ok: true }))
  app.get('/api', async () => db.select().from(budget).get())
  app.put('/api', async (req, reply) => {
    const result = z
      .object({
        version: z.int().nonnegative(),
        data: schema,
        restore: z.boolean().optional(),
        reopenFrom: z.string().optional(),
      })
      .safeParse(req.body)
    if (!result.success)
      return reply.code(400).send({ message: 'Campo non valido: ' + result.error.issues[0].path.join('.') })
    const { version, data } = result.data
    try {
      validate(data)
      const current = await db.select().from(budget).get()
      if (!current || current.version !== version)
        return reply.code(409).send({ message: 'Dati modificati in un’altra scheda. Ricarica la pagina.' })
      checkClosingUpdate(schema.parse(current.data), data, result.data.reopenFrom)
      // Backups can be restored offline. Unverified sources are checked at the next sync.
      if (!result.data.restore) prices.checkChanges(current.data, data)
    } catch (e) {
      return reply.code(400).send({ message: (e as Error).message })
    }
    const updated = await db
      .update(budget)
      .set({ version: version + 1, data })
      .where(eq(budget.version, version))
      .returning()
      .get()
    if (!updated)
      return reply.code(409).send({ message: 'Dati modificati in un’altra scheda. Ricarica la pagina.' })
    return updated
  })
  const prices = quoteService(sql)
  let pending: Set<string> | undefined
  let running = false
  let lastRun = ''
  let lastMessages: string[] = []
  let lastSources = ''
  function sources(data: Data) {
    return JSON.stringify(data.invest?.instruments.map((i) => [i.id, binding(i)]))
  }
  async function refresh(version?: number, through = romeClock().through) {
    if (running) throw Error('Aggiornamento in corso. Riprova tra poco.')
    running = true
    try {
      const current = (await db.select().from(budget).get())!
      if (version !== undefined && current.version !== version)
        throw Error('Archivio modificato. Ricarica la pagina.')
      const automatic = version === undefined
      const { quotes, messages, retry } = await prices.refresh(
        current.data,
        through,
        automatic ? pending : undefined,
      )
      if (automatic) pending = retry
      lastSources = sources(current.data)
      lastMessages = messages
      if (!quotes.length) return { snapshot: current, messages }
      const inv = current.data.invest!
      const data = schema.parse({ ...current.data, invest: { ...inv, quotes: [...inv.quotes, ...quotes] } })
      validate(data)
      checkClosingUpdate(schema.parse(current.data), data)
      const snapshot = await db
        .update(budget)
        .set({ version: current.version + 1, data })
        .where(eq(budget.version, current.version))
        .returning()
        .get()
      if (!snapshot) throw Error('Archivio modificato durante la richiesta. Riprova.')
      return { snapshot, messages }
    } finally {
      running = false
    }
  }
  app.get('/api/quotes', async () => {
    const current = (await db.select().from(budget).get())!
    const messages = !lastSources || lastSources === sources(current.data) ? lastMessages : []
    return { messages, options: prices.options(current.data) }
  })
  app.post('/api/quotes/discover', async (req, reply) => {
    const input = z
      .object({
        provider: z.enum(['eodhd', 'twelve']),
        isin,
        ticker: code,
        market: code,
        listing: z.object({ symbol: code, quoteMarket: code }).optional(),
      })
      .strict()
      .safeParse(req.body)
    if (!input.success) return reply.code(400).send({ message: 'Verifica ISIN, ticker e mercato.' })
    if (running) return reply.code(409).send({ message: 'Aggiornamento in corso. Riprova tra poco.' })
    running = true
    try {
      const current = (await db.select().from(budget).get())!
      const { listing, ...identity } = input.data
      return await prices.discover(current.data, identity, listing)
    } finally {
      running = false
    }
  })
  app.post('/api/quotes/test', async (req, reply) => {
    const input = z
      .object({
        version: z.int().nonnegative(),
        instrument: z.string().min(1).max(100),
        cachedOnly: z.boolean().optional(),
      })
      .safeParse(req.body)
    if (!input.success) return reply.code(400).send({ message: 'Scegli uno strumento valido.' })
    if (running) return reply.code(409).send({ message: 'Aggiornamento in corso. Riprova tra poco.' })
    running = true
    try {
      const current = (await db.select().from(budget).get())!
      if (current.version !== input.data.version)
        return reply.code(409).send({ message: 'Archivio modificato. Ricarica la pagina.' })
      const i = current.data.invest?.instruments.find((x) => x.id === input.data.instrument)
      if (!i || i.provider === 'manual')
        return reply.code(400).send({ message: 'Configura la fonte in Strumenti.' })
      const result = await prices.test(current.data, i, input.data.cachedOnly)
      return { result, options: prices.options(current.data) }
    } finally {
      running = false
    }
  })
  app.post('/api/quotes', async (req, reply) => {
    const input = z.object({ version: z.int().nonnegative() }).safeParse(req.body)
    if (!input.success) return reply.code(400).send({ message: 'Versione mancante' })
    try {
      const result = await refresh(input.data.version)
      return { ...result, options: prices.options(result.snapshot.data) }
    } catch (e) {
      return reply
        .code(409)
        .send({ message: e instanceof z.ZodError ? 'Prezzi non validi' : (e as Error).message })
    }
  })
  if (staticFiles && (process.env.TWELVE_DATA_API_KEY || process.env.EODHD_API_TOKEN)) {
    const tick = async () => {
      const { through } = romeClock()
      if (running || (lastRun === through && !pending?.size)) return
      if (lastRun !== through) pending = undefined
      lastRun = through
      try {
        await refresh(undefined, through)
      } catch {
        pending = undefined
        lastSources = ''
        lastMessages = ['Aggiornamento automatico non riuscito. Riprova da Quotazioni.']
      }
    }
    const timer = setInterval(tick, 60000)
    timer.unref()
    app.addHook('onClose', async () => {
      clearInterval(timer)
    })
    app.addHook('onListen', async () => {
      void tick()
    })
  }
  return app
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const app = await server(process.env.DATA_DIR || 'data')
  await app.listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 3000) })
}
