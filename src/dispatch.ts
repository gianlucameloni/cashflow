import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Data } from './types.js'
import { local, money } from './model.js'
import { alertTitles, notificationCenter, type Center, type ChannelStatus, type Summary } from './alerts.js'

type Status = ChannelStatus['channels'][number]
type Delivery = { name: string; send?: (message: string) => Promise<void> }

function channels(env: NodeJS.ProcessEnv, post: typeof fetch) {
  const targets: Delivery[] = []
  async function send(url: string, body: string, token?: string, json = false) {
    const response = await post(url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': json ? 'application/json' : 'text/plain; charset=utf-8',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body,
      signal: AbortSignal.timeout(10000),
    })
    await response.body?.cancel()
    if (!response.ok) throw Error()
  }
  for (const [name, url, token, json] of [
    ['ntfy', env.CASHFLOW_NTFY_URL, env.CASHFLOW_NTFY_TOKEN, false],
    ['Webhook', env.CASHFLOW_WEBHOOK_URL, env.CASHFLOW_WEBHOOK_TOKEN, true],
  ] as const) {
    if (!url) continue
    const target = URL.parse(url)
    if (!target || target.protocol !== 'https:' || target.username || target.password || target.hash) {
      targets.push({ name })
      continue
    }
    targets.push({
      name,
      send: (message) => send(target.href, json ? JSON.stringify({ message }) : message, token, json),
    })
  }
  const token = env.CASHFLOW_TELEGRAM_TOKEN,
    chat = env.CASHFLOW_TELEGRAM_CHAT
  if (token || chat) {
    const name = 'Telegram'
    if (!token || !/^\d+:[A-Za-z0-9_-]+$/.test(token) || !chat) targets.push({ name })
    else
      targets.push({
        name,
        send: (message) =>
          send(
            'https://api.telegram.org/bot' + token + '/sendMessage',
            JSON.stringify({ chat_id: chat, text: message }),
            undefined,
            true,
          ),
      })
  }
  return targets
}

// Use a fixed vocabulary. No user-authored strings, account identifiers,
// instruments, URLs or labels from the ledger are included, even with amounts.
export function digest(center: Center, day: string, amounts = false) {
  const lines: string[] = []
  for (const [kind, title] of Object.entries(alertTitles)) {
    const items = center.alerts.filter((a) => a.kind === kind)
    if (!items.length) continue
    const values = amounts
      ? items.slice(0, 3).flatMap((a) => (a.amount === undefined ? [] : [money(a.amount)]))
      : []
    lines.push([title, '× ' + items.length, ...values].join(' · '))
  }
  const summary = (name: string, s: Summary) => {
    if (!s.count) return
    lines.push(
      name +
        ' · ' +
        (amounts
          ? 'Entrate ' +
            money(s.income) +
            ' · Spese ' +
            money(s.spending) +
            ' · Risparmio ' +
            money(s.income - s.spending)
          : 'Riepilogo disponibile'),
    )
  }
  if (local(day).getDay() === 1) summary('Settimana precedente', center.week)
  if (day.endsWith('-01')) summary('Mese precedente', center.month)
  return lines.length
    ? [
        'Cashflow · ' + day.split('-').reverse().join('/'),
        ...lines,
        'Apri il centro notifiche per i dettagli.',
      ].join('\n')
    : ''
}

export function notifier(dir: string, read: () => Promise<Data>, env: NodeJS.ProcessEnv, post: typeof fetch) {
  const enabled = env.CASHFLOW_NOTIFICATIONS === '1'
  const amounts = env.CASHFLOW_NOTIFY_AMOUNTS === '1'
  const targets = channels(env, post)
  const db =
    enabled && targets.some((t) => t.send)
      ? new DatabaseSync(resolve(dir, 'notifications.sqlite'))
      : undefined
  db?.exec(
    'CREATE TABLE IF NOT EXISTS deliveries (name TEXT PRIMARY KEY, day TEXT NOT NULL, state TEXT NOT NULL)',
  )
  const save = db?.prepare('INSERT OR REPLACE INTO deliveries (name,day,state) VALUES (?,?,?)')
  function status(): ChannelStatus {
    return {
      enabled,
      amounts,
      channels: targets.map(({ name, send }): Status => {
        if (!send) return { name, state: 'invalid' }
        const row = db?.prepare('SELECT day, state FROM deliveries WHERE name=?').get(name)
        return row
          ? { name, state: row.state as Status['state'], date: String(row.day) }
          : { name, state: 'pending' }
      }),
    }
  }
  const clock = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Rome',
    dateStyle: 'short',
    timeStyle: 'short',
  })
  let running = false,
    closed = false
  async function tick(now = new Date()) {
    if (!db || running || closed) return
    const stamp = clock.format(now),
      day = stamp.slice(0, 10)
    if (stamp.slice(-5, -3) < '08') return
    const due = status().channels.filter((t) => t.state !== 'invalid' && t.date !== day)
    if (!due.length) return
    running = true
    try {
      const message = digest(notificationCenter(await read(), day), day, amounts)
      for (const target of targets) {
        if (!target.send || !due.some((t) => t.name === target.name) || closed) continue
        // Claim before sending to avoid duplicate deliveries after process restart.
        save!.run(target.name, day, message ? 'pending' : 'idle')
        if (!message) continue
        let delivered = false
        try {
          await target.send(message)
          delivered = true
        } catch {
          /* Do not log request URLs or tokens. */
        }
        if (!closed) save!.run(target.name, day, delivered ? 'sent' : 'failed')
      }
    } finally {
      running = false
    }
  }
  return {
    status,
    tick,
    close() {
      closed = true
      db?.close()
    },
  }
}

export function installAlerts(
  app: FastifyInstance,
  read: () => Promise<Data>,
  schedule: boolean,
  dir: string,
) {
  const service = notifier(dir, read, schedule ? process.env : {}, fetch)
  let timer: NodeJS.Timeout | undefined
  app.get('/api/notifications', async () => service.status())
  app.addHook('onClose', async () => {
    clearInterval(timer)
    service.close()
  })
  if (schedule && service.status().enabled) {
    const run = () => void service.tick().catch(() => app.log.warn('Controllo notifiche non riuscito'))
    app.addHook('onListen', async () => {
      timer = setInterval(run, 60000)
      timer.unref()
      run()
    })
  }
}
