import { useEffect, useState } from 'react'
import { ArrowRight, RefreshCw } from 'lucide-react'
import type { Data, Props } from './types'
import { book, emptyInvest } from './invest'
import { money, today, forecast, pendingEntries } from './model'
import { sum, offsetDays } from './analytics'
import { pretty } from './MoveForm'
import { Chart } from './ui'
import './investments.css'

type Snapshot = { data: Data; version: number }
export function SyncQuotes({
  demo,
  version,
  sync,
}: {
  demo: boolean
  version: number
  sync: (s: Snapshot) => void
}) {
  const [messages, set] = useState<string[]>([]),
    [busy, wait] = useState(false)
  useEffect(() => {
    if (demo) return
    const c = new AbortController()
    fetch('/api/quotes', { signal: c.signal })
      .then((r) => r.json())
      .then((j) => set(j.messages ?? []))
      .catch(() => {})
    return () => c.abort()
  }, [demo, version])
  async function refresh() {
    wait(true)
    try {
      const r = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      })
      const j = await r.json()
      if (!r.ok) {
        set([j.message])
        return
      }
      sync(j.snapshot)
      set(j.messages)
    } catch {
      set(['Server non raggiungibile. Le quotazioni locali restano disponibili.'])
    } finally {
      wait(false)
    }
  }
  return (
    <section className="panel stack">
      <div className="between">
        <div>
          <h2>Chiusure giornaliere in euro</h2>
          <p>
            {demo
              ? 'La demo usa solo prezzi di esempio.'
              : 'Alle 22:00, ora italiana. Configura la fonte in Strumenti e la relativa chiave sul server.'}
          </p>
        </div>
        {!demo && (
          <button disabled={busy} onClick={refresh}>
            <RefreshCw />
            {busy ? 'Aggiornamento…' : 'Aggiorna ora'}
          </button>
        )}
      </div>
      <div role="status">
        {messages.map((m, i) => (
          <div key={i}>{m}</div>
        ))}
      </div>
    </section>
  )
}

const unit = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 6 })
const pct = (n: number) => n.toLocaleString('it-IT', { style: 'percent', maximumFractionDigits: 2 })
const signed = (n: number) => (n > 0 ? '+' : '') + money(n)

export function Investments({ data, go }: Props) {
  const [id, select] = useState('')
  const inv = data.invest ?? emptyInvest()
  const now = today()
  const positions = book(inv, now).filter((p) => !id || p.portfolio === id)
  const active = positions.filter((p) => p.quantity)
  const cost = sum(active, (p) => p.cost),
    value = sum(active, (p) => p.value)
  const realized = sum(positions, (p) => p.realized)
  const liquid = forecast(data, now.slice(0, 7), '', true).rows[+now.slice(-2) - 1].balances
  const linked = new Set(inv.portfolios.filter((p) => !id || p.id === id).map((p) => p.account))
  const accounts = data.accounts.filter((a) => linked.has(a.id))
  const brokers = accounts.filter((a) => a.kind === 'broker')
  const banks = accounts.filter((a) => a.kind !== 'broker')
  const unsettled = pendingEntries(data, now).filter(
    ({ item }) => item.investId && brokers.some((a) => a.id === item.account),
  )
  const due = sum(unsettled, ({ item }) => item.value)
  const cash = sum(brokers, (a) => liquid[a.id] ?? 0)
  const totals = (
    <>
      {brokers.map((a) => (
        <div className="fin-between" key={a.id}>
          <span>Liquidità broker · {a.name}</span>
          <b className="amount">{money(liquid[a.id] ?? 0)}</b>
        </div>
      ))}
      {!!due && (
        <div className="fin-between">
          <span>Regolamenti in sospeso</span>
          <b className="amount">{signed(due)}</b>
        </div>
      )}
      <div className="fin-between">
        <b>{id ? 'Totale portafoglio' : 'Totale portafogli'}</b>
        <b className="amount">{money(cash + value + due)}</b>
      </div>
      {!!brokers.length && (
        <small>Il totale comprende i titoli e la liquidità di ciascun conto broker una sola volta.</small>
      )}
      {banks.map((a) => (
        <small key={a.id}>
          Conto di regolamento · {a.name}. Il saldo è escluso dal totale degli investimenti.
        </small>
      ))}
    </>
  )
  const instrument = (key: string) => inv.instruments.find((i) => i.id === key)!
  const grouping = (field: 'assetClass' | 'region') => {
    const slices = new Map<string, number>()
    for (const p of active) {
      const key = instrument(p.instrument)[field]
      slices.set(key, (slices.get(key) ?? 0) + p.value)
    }
    const rows = Array.from(slices, ([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
    return (
      <section className="panel stack">
        <h2>{field === 'region' ? 'Aree dichiarate' : 'Classi di attività'}</h2>
        <div className="inv-breakdown">
          <Chart
            height={150}
            option={{ series: [{ type: 'pie', radius: ['60%', '85%'], label: { show: false }, data: rows }] }}
          />
          <div>
            {rows.map((r, i) => (
              <div className="between inv-slice" key={r.name}>
                <span>
                  <i
                    style={{
                      background: [
                        '#128677',
                        '#7468dc',
                        '#ed9c58',
                        '#5089df',
                        '#e27289',
                        '#85baa6',
                        '#b899de',
                      ][i % 7],
                    }}
                  />
                  {r.name}
                </span>
                <b className="amount">{pct(r.value / value)}</b>
              </div>
            ))}
          </div>
        </div>
      </section>
    )
  }
  if (!positions.length && !id) {
    const next = !inv.portfolios.length ? 'portfolios' : !inv.instruments.length ? 'instruments' : 'trades'
    return (
      <section className="panel stack">
        <h2>Inizia dal tuo portafoglio</h2>
        <p>
          Scegli un conto esistente o indica la liquidità presso il broker. Aggiungi lo strumento e registra
          le quote che possiedi con il prezzo medio di carico.
        </p>
        {!!inv.portfolios.length && totals}
        <div className="row">
          <button className="primary" onClick={() => go(next)}>
            {
              {
                portfolios: 'Crea portafoglio',
                instruments: 'Aggiungi strumento',
                trades: 'Registra posizione',
              }[next]
            }
            <ArrowRight />
          </button>
          <button onClick={() => go('baseline')}>Situazione iniziale</button>
        </div>
      </section>
    )
  }
  return (
    <div className="stack inv-overview">
      <div className="between">
        <select aria-label="Portafoglio" value={id} onChange={(e) => select(e.target.value)}>
          <option value="">Tutti i portafogli</option>
          {inv.portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="row">
          <button onClick={() => go('quotes')}>Quotazioni</button>
          <button className="primary" onClick={() => go('trades')}>
            Operazioni <ArrowRight />
          </button>
        </div>
      </div>
      <div className="grid4">
        {(
          [
            ['Valore titoli', value],
            ['Costo delle posizioni', cost],
            ['Risultato latente', value - cost],
            ['Realizzato lordo', realized],
          ] as const
        ).map(([label, n], i) => (
          <div key={label} className={'panel inv-total ' + (i === 0 ? 'inv-feature' : '')}>
            <span>{label}</span>
            <strong className="amount">{i >= 2 ? signed(n) : money(n)}</strong>
            {i === 2 && !!cost && <span className="amount">{pct(n / cost)} sul costo</span>}
          </div>
        ))}
      </div>
      <section className="panel stack">
        <div className="between">
          <h2>Posizioni al {pretty(now)}</h2>
          <button onClick={() => go('performance')}>
            Performance complessiva <ArrowRight />
          </button>
        </div>
        {!active.length && <p>Nessuna posizione aperta.</p>}
        {active.map((p) => {
          const i = instrument(p.instrument)
          const source = inv.quotes.find(
            (q) => q.instrument === p.instrument && q.date === p.quoteDate,
          )?.source
          return (
            <div key={p.portfolio + ':' + p.instrument} className="inv-position">
              <div>
                <h3>
                  {i.ticker} · {i.market}
                </h3>
                <small>
                  {i.name} · {inv.portfolios.find((x) => x.id === p.portfolio)?.name}
                </small>
              </div>
              <div>
                <small>Quote · PMC</small>
                <b className="amount">
                  {unit(p.quantity)} × {unit(p.cost / 100 / p.quantity)} €
                </b>
              </div>
              <div>
                <small>
                  {p.quoteDate
                    ? (source === 'manual' ? 'Manuale' : source) + ' · ' + pretty(p.quoteDate)
                    : 'Senza prezzo di mercato'}
                </small>
                <b className="amount">{p.quoteDate ? unit(p.price) + ' €' : 'Al costo'}</b>
                {p.quoteDate && p.quoteDate < offsetDays(now, -5) && <small>Prezzo da verificare</small>}
              </div>
              <div>
                <small>Valore · Risultato</small>
                <b className="amount">{money(p.value)}</b>
                <small className="amount">{p.quoteDate ? signed(p.value - p.cost) : '—'}</small>
              </div>
            </div>
          )
        })}
        {active.some((p) => !p.quoteDate) && (
          <p className="alert">
            Per i titoli senza quotazione il patrimonio usa il costo. Il risultato latente è parziale.
          </p>
        )}
        {totals}
      </section>
      {!!value && (
        <div className="grid2">
          {grouping('assetClass')}
          {grouping('region')}
        </div>
      )}
    </div>
  )
}
