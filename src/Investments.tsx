import { OrderControl, useListOrder } from './ListOrderControl'
import { openPositions } from './listOrder'
import { DataTable, Pair, Pairs, useView, ViewToggle, type Column } from './DataTable'
import { useEffect, useState } from 'react'
import { ArrowRight, RefreshCw } from 'lucide-react'
import type { quoteService } from './quotes'
import type { Data, Props } from './types'
import { book, emptyInvest } from './invest'
import { money, today, forecast, pendingEntries } from './model'
import { sum, offsetDays } from './analytics'
import { pretty } from './MoveForm'
import { Chart, HelpTip } from './ui'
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
  const order = useListOrder()
  type Service = ReturnType<typeof quoteService>
  const [options, replace] = useState<ReturnType<Service['options']>>([])
  const [id, choose] = useState('')
  type Result = Awaited<ReturnType<Service['test']>>
  const [result, show] = useState<(Result & { symbol: string }) | { error: string }>()
  const [messages, set] = useState<string[]>([])
  const [busy, wait] = useState<'test' | 'refresh'>()
  const selected = options.find((o) => o.id === id) ?? options[0]
  useEffect(() => show(undefined), [version, demo])
  useEffect(() => {
    if (demo || busy) return
    const c = new AbortController()
    async function load() {
      try {
        const r = await fetch('/api/quotes', { signal: c.signal })
        if (!r.ok) throw Error()
        const j = await r.json()
        if (c.signal.aborted) return
        replace(j.options ?? [])
        set(j.messages ?? [])
      } catch {
        if (!c.signal.aborted) set(['Impossibile leggere i limiti locali. Ricarica la pagina.'])
      }
    }
    void load()
    const timer = setInterval(() => void load(), 60000)
    return () => {
      c.abort()
      clearInterval(timer)
    }
  }, [demo, version, busy])
  async function run(test: boolean) {
    if (busy) return
    wait(test ? 'test' : 'refresh')
    show(undefined)
    try {
      const r = await fetch(test ? '/api/quotes/test' : '/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version,
          instrument: test ? selected.id : undefined,
          cachedOnly: test && selected.cached,
        }),
      })
      const j = await r.json()
      if (!r.ok) {
        show({ error: j.message || 'Richiesta non riuscita.' })
        return
      }
      replace(j.options ?? [])
      if (test) show({ ...j.result, symbol: selected.symbol })
      else {
        sync(j.snapshot)
        set(j.messages)
      }
    } catch {
      show({ error: 'Server non raggiungibile. Le quotazioni locali restano disponibili.' })
    } finally {
      wait(undefined)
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
              : selected
                ? 'Aggiornamento alle 22:00, ora italiana.'
                : 'Per le quotazioni automatiche seleziona un fornitore in Strumenti e configura la chiave sul server.'}
          </p>
        </div>
        {!demo && (
          <button disabled={!!busy || !selected} onClick={() => run(false)}>
            <RefreshCw />
            {busy === 'refresh' ? 'Aggiornamento…' : 'Aggiorna ora'}
          </button>
        )}
      </div>
      {!demo && selected && (
        <div className="stack separated">
          <div className="row quote-test">
            <label>
              Strumento da testare
              <select
                value={selected.id}
                disabled={!!busy}
                onChange={(e) => {
                  choose(e.target.value)
                  show(undefined)
                }}
              >
                {order('instruments', options).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.holding ? o.holding + ' → ' + o.symbol : o.symbol + ' · ' + o.market} ·{' '}
                    {o.provider === 'eodhd' ? 'EODHD' : 'Twelve Data'}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={!!busy || !!selected.reason} onClick={() => run(true)}>
              {busy === 'test' ? 'Verifica in corso…' : 'Testa quotazione'}
            </button>
          </div>
          {selected.holding && (
            <small>
              Negoziazione {selected.holding} · Quotazione {selected.listing} in euro.
            </small>
          )}
          <small>
            {selected.cached
              ? 'Prossimo test gratuito finché il risultato è in memoria.'
              : selected.calls === 1
                ? 'Al massimo 1 chiamata.'
                : 'Al massimo 2 chiamate.'}{' '}
            Il test non salva prezzi. «Aggiorna ora» aggiorna tutti gli strumenti.
          </small>
          <small>
            Quota locale giornaliera · {selected.remaining} di {selected.daily} chiamate rimaste
            {selected.reserve > 0 && ' · Riservate per le 22:00 fino a ' + selected.reserve}
            <HelpTip label="Quota delle quotazioni">
              Cashflow conta solo le proprie richieste, anche quelle fallite. Le altre app che usano la stessa
              chiave potrebbero ridurre la quota effettiva. Il conteggio giornaliero riparte alle 00:00 UTC.
              Per 15 minuti puoi riutilizzare i dati della stessa seduta.
            </HelpTip>
          </small>
          {selected.reason && <small>{selected.reason}</small>}
        </div>
      )}
      {!demo && result && (
        <div role="status" className="between">
          {'price' in result && result.price !== undefined ? (
            <span>
              {result.symbol} · Chiusura del {pretty(result.date)} ·{' '}
              <b className="amount">{unit(result.price)} €</b>
            </span>
          ) : (
            <span>{result.error}</span>
          )}
          {'calls' in result && (
            <small>
              {result.calls === 0
                ? 'Nessuna nuova chiamata'
                : result.calls === 1
                  ? '1 chiamata effettuata'
                  : result.calls + ' chiamate effettuate'}
            </small>
          )}
        </div>
      )}
      {!demo && messages.length > 0 && (
        <div role="status">
          <small>Ultimo aggiornamento</small>
          {messages.map((m, i) => (
            <div key={i}>{m}</div>
          ))}
        </div>
      )}
    </section>
  )
}

const unit = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 6 })
const pct = (n: number) => n.toLocaleString('it-IT', { style: 'percent', maximumFractionDigits: 2 })
const signed = (n: number) => (n > 0 ? '+' : '') + money(n)

export function Investments({ data, go }: Props) {
  const order = useListOrder()
  const [id, select] = useState('')
  const [view, setView] = useView('investments')
  const inv = data.invest ?? emptyInvest()
  const now = today()
  const positions = book(inv, now).filter((p) => !id || p.portfolio === id)
  const held = openPositions(data, now)
  const active = order(
    'positions',
    held.filter((p) => !id || p.portfolio === id),
  )
  const cost = sum(active, (p) => p.cost),
    value = sum(active, (p) => p.value)
  const realized = sum(positions, (p) => p.realized)
  const liquid = forecast(data, now.slice(0, 7), '', true).rows[+now.slice(-2) - 1].balances
  const linked = new Set(inv.portfolios.filter((p) => !id || p.id === id).map((p) => p.account))
  const accounts = order('accounts', data.accounts).filter((a) => linked.has(a.id))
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
          <span>Liquidità presso il broker · {a.name}</span>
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
  type Position = (typeof held)[number]
  const portfolio = (p: Position) => inv.portfolios.find((x) => x.id === p.portfolio)?.name
  const quotation = (p: Position) => {
    if (!p.quoteDate) return 'Senza prezzo di mercato'
    const source = inv.quotes.find((q) => q.instrument === p.instrument && q.date === p.quoteDate)?.source
    return (
      pretty(p.quoteDate) +
      ' · ' +
      (source === 'manual' ? 'Manuale' : source) +
      (p.quoteDate < offsetDays(now, -5) ? ' · Prezzo da verificare' : '')
    )
  }
  const tone = (n: number) => 'amount ' + (n < 0 ? 'negative' : n > 0 ? 'positive' : '')
  const columns: Column<Position>[] = [
    { key: 'portfolio', label: 'Portafoglio', by: 'portfolio', level: 3, cell: portfolio },
    {
      key: 'quantity',
      label: 'Quote',
      by: 'quantity',
      level: 3,
      num: true,
      cell: (p) => <span className="amount">{unit(p.quantity)}</span>,
    },
    {
      key: 'average',
      label: 'PMC',
      by: 'average',
      level: 2,
      num: true,
      cell: (p) => <span className="amount">{unit(p.cost / 100 / p.quantity)} €</span>,
    },
    {
      key: 'price',
      label: 'Prezzo',
      by: 'price',
      level: 2,
      num: true,
      cell: (p) => (p.quoteDate ? <span className="amount">{unit(p.price)} €</span> : 'Al costo'),
    },
    {
      key: 'value',
      label: 'Valore',
      by: 'value',
      level: 0,
      num: true,
      cell: (p) => <span className="amount">{money(p.value)}</span>,
      total: <span className="amount">{money(value)}</span>,
    },
    {
      key: 'gain',
      label: 'Risultato',
      by: 'gain',
      level: 1,
      num: true,
      cell: (p) =>
        p.gain === undefined ? (
          '—'
        ) : (
          <>
            <span className={tone(p.gain)}>{signed(p.gain)}</span>
            {!!p.cost && (
              <>
                <br />
                <small className="amount">
                  {p.gain > 0 ? '+' : ''}
                  {pct(p.gain / p.cost)}
                </small>
              </>
            )}
          </>
        ),
      total: (
        <>
          <span className={tone(value - cost)}>{signed(value - cost)}</span>
          {active.some((p) => !p.quoteDate) && (
            <>
              <br />
              <small>Parziale</small>
            </>
          )}
        </>
      ),
    },
  ]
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
          {order('portfolios', inv.portfolios).map((p) => (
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
      <div className="grid4 metric-grid">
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
      <section className="panel stack inv-positions">
        <div className="between">
          <h2>Posizioni al {pretty(now)}</h2>
          <div className="row">
            <OrderControl group="positions" items={held} />
            {!!active.length && <ViewToggle view={view} change={setView} />}
            <button onClick={() => go('performance')}>
              Performance complessiva <ArrowRight />
            </button>
          </div>
        </div>
        {!active.length && <p>Nessuna posizione aperta.</p>}
        {view === 'table' && !!active.length && (
          <DataTable
            label="Posizioni"
            group="positions"
            name="Titolo"
            sub={(p) => <small>{instrument(p.instrument).name}</small>}
            columns={columns}
            rows={active}
            footer="Totale titoli"
            details={(p) => (
              <>
                <Pairs>
                  <Pair label="Costo della posizione">
                    <span className="amount">{money(p.cost)}</span>
                  </Pair>
                  <Pair label="Quotazione">{quotation(p)}</Pair>
                </Pairs>
                <div className="row">
                  <button onClick={() => go('trades')}>Operazioni</button>
                  <button onClick={() => go('quotes')}>Quotazioni</button>
                </div>
              </>
            )}
          />
        )}
        {view === 'cards' &&
          active.map((p) => {
            const i = instrument(p.instrument)
            return (
              <div key={p.id} className="inv-position">
                <div className="inv-security">
                  <h3>
                    {i.ticker} · {i.market}
                  </h3>
                  <small>
                    {i.name} · {portfolio(p)}
                  </small>
                </div>
                <div>
                  <small>Quote × PMC</small>
                  <b className="amount">
                    {unit(p.quantity)} × {unit(p.cost / 100 / p.quantity)} €
                  </b>
                </div>
                <div>
                  <small>Prezzo</small>
                  <b className="amount">{p.quoteDate ? unit(p.price) + ' €' : 'Al costo'}</b>
                </div>
                <div>
                  <small>Valore</small>
                  <b className="amount">{money(p.value)}</b>
                </div>
                <div>
                  <small>Risultato</small>
                  <b className="amount">{p.quoteDate ? signed(p.value - p.cost) : '—'}</b>
                </div>
                <small className="inv-source">{quotation(p)}</small>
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
