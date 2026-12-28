import { useListOrder } from './ListOrderControl'
import { StampDetails } from './StampDetails'
import { cashStart } from './monitoring'
import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, CalendarCheck, CircleCheck, Link2, Percent, TriangleAlert } from 'lucide-react'
import type { Data, Move, Props } from './types'
import type { YieldDay, YieldEvent } from './yieldTypes'
import { cents, money, onDay, shift, today, uid } from './model'
import { addCategories } from './financeOps'
import { group, offsetDays, sum } from './analytics'
import { hasYield, openingState, project, monetary, plannedYield } from './yields'
import { DraftActions, AccountNotice, Chart, labelDate, Modal, PrivateInput } from './ui'
import './returns.css'

const dateLabel = (d: string) => d.split('-').reverse().join('/')
const pct = (v: number) => v.toLocaleString('it-IT', { maximumFractionDigits: 3 }) + '%'
const principal = (e: YieldEvent) => !monetary(e)
const weighted = (rows: YieldDay[]) => {
  const capital = sum(rows, (r) => r.eligible)
  return capital ? sum(rows, (r) => r.rate * r.eligible) / capital : 0
}
const sourceName = (data: Data, id: string) => data.accounts.find((a) => a.id === id)?.name ?? 'Conto'
const sameDay = (e: YieldEvent, m: Move) => m.start === e.date && m.value === e.sum
const amount = (n: number) => <span className="amount">{money(Math.round(n))}</span>
const yearAhead = (date: string) => onDay(shift(date.slice(0, 7), 12), +date.slice(-2))
const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date)

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <section className="panel cf-yield-metric">
      <span>{label}</span>
      <strong className="amount">{value}</strong>
      <small>{detail}</small>
    </section>
  )
}

export function Settlement({
  data,
  save,
  event,
  close,
}: {
  data: Data
  save: Props['save']
  event: YieldEvent
  close: () => void
}) {
  const now = today()
  const account = data.accounts.find((a) => a.id === event.account)!
  const match = data.moves.find((m) => m.id === event.matched)
  const candidates = data.moves
    .filter(
      (m) =>
        m.account === event.account &&
        m.start <= now &&
        !m.yieldKey &&
        !m.frequency &&
        !m.to &&
        !m.splits?.length &&
        m.kind !== 'adjustment' &&
        (!m.status || m.status === 'confirmed') &&
        Math.sign(m.value) === Math.sign(event.sum),
    )
    .sort(
      (a, b) =>
        Number(sameDay(event, b)) - Number(sameDay(event, a)) ||
        Number(b.value === event.sum) - Number(a.value === event.sum) ||
        Math.abs(Date.parse(event.date) - Date.parse(a.start)) -
          Math.abs(Date.parse(event.date) - Date.parse(b.start)),
    )
  const [current, select] = useState(candidates.find((m) => sameDay(event, m))?.id ?? '')
  const [raw, setRaw] = useState((Math.abs(event.sum) / 100).toFixed(2).replace('.', ','))
  const [date, setDate] = useState(event.date)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const selected = candidates.find((m) => m.id === current)
  const actual = match?.value ?? selected?.value ?? Math.sign(event.sum) * cents(raw)
  const duplicate = candidates.some((m) => m.start === date && m.value === actual)
  async function commit(next: Data) {
    wait(true)
    try {
      if (await save(next)) close()
      else warn('Verifica i dati e riprova.')
    } finally {
      wait(false)
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (match || busy) return
    if (selected) {
      await commit({
        ...data,
        moves: data.moves.map((m) =>
          m.id === selected.id ? { ...m, status: 'confirmed', yieldKey: event.key } : m,
        ),
      })
      return
    }
    if (!Number.isSafeInteger(actual) || !(cents(raw) > 0) || date > now || date < account.start)
      return warn('Indica un importo positivo e una data valida.')
    if (
      duplicate &&
      !confirm('Esiste già un movimento dello stesso importo e della stessa data. Registrarne un altro?')
    )
      return
    const move: Move = {
      ...plannedYield(event),
      id: uid(),
      start: date,
      value: actual,
      status: 'confirmed',
      yieldKey: event.key,
    }
    await commit(addCategories({ ...data, moves: [...data.moves, move] }, [move.category]))
  }
  return (
    <Modal title={match ? 'Dettaglio liquidazione' : 'Abbina liquidazione'} onClose={close}>
      <form className="stack cf-yield-dialog" onSubmit={submit}>
        <div className="cf-yield-details">
          <strong>{event.name}</strong>
          <div className="between">
            {account.name}
            <span>{dateLabel(event.date)}</span>
          </div>
          <div className="between">
            Importo previsto <b>{amount(event.sum)}</b>
          </div>
          <StampDetails event={event} />
          {Number.isFinite(actual) && (
            <div className="between">
              Scostamento{' '}
              <b className={event.sum !== actual ? 'negative' : ''}>{amount(actual - event.sum)}</b>
            </div>
          )}
        </div>
        {match ? (
          <>
            <div className="between">
              <div>
                <b>{match.name}</b>
                <p>
                  {dateLabel(match.start)} · {match.category}
                </p>
              </div>
              <b>{amount(match.value)}</b>
            </div>
            <p>
              Scollegando la liquidazione, il movimento resta nello storico e l’importo previsto torna nel
              calendario. Se rappresentano la stessa operazione, la previsione conterà entrambi.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                commit({
                  ...data,
                  moves: data.moves.map((m) => (m.id === match.id ? { ...m, yieldKey: undefined } : m)),
                })
              }
            >
              Scollega movimento
            </button>
          </>
        ) : (
          <>
            <p>
              Riconcilia separatamente interessi lordi, ritenute e costi. Per un movimento già importato
              scegli l’accredito o l’addebito corrispondente.
            </p>
            {!candidates.length && (
              <p>Nessun movimento compatibile da collegare. Puoi registrare la liquidazione qui sotto.</p>
            )}
            <label>
              Movimento da collegare
              <select
                className="amount"
                disabled={!candidates.length}
                value={current}
                onChange={(e) => {
                  select(e.target.value)
                  warn('')
                }}
              >
                <option value="">Registra un nuovo movimento</option>
                {candidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {dateLabel(m.start)} · {m.name} · {money(m.value)}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <div className="cf-yield-details">
                <b>{selected.name}</b>
                <div className="between">
                  {dateLabel(selected.start)}
                  {amount(selected.value)}
                </div>
                <p>
                  Il movimento esistente manterrà data, importo e categoria. Nessun altro movimento verrà
                  creato.
                </p>
              </div>
            ) : (
              <>
                <div className="grid2">
                  <label>
                    Data effettiva
                    <input
                      type="date"
                      min={account.start}
                      max={now}
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <label>
                    {event.sum > 0 ? 'Accredito' : 'Addebito'} effettivo (€)
                    <PrivateInput
                      className="amount"
                      inputMode="decimal"
                      value={raw}
                      required
                      onChange={(e) => setRaw(e.target.value)}
                    />
                  </label>
                </div>
                {duplicate && (
                  <div className="alert">Possibile duplicato. Controlla i movimenti da collegare.</div>
                )}
              </>
            )}
            <DraftActions error={error}>
              <button className="primary" type="submit" disabled={busy}>
                {selected ? 'Collega movimento' : 'Registra liquidazione'}
              </button>
            </DraftActions>
          </>
        )}
        {match && error && (
          <p role="alert" className="negative">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

const chartTypes = [
  'Interessi cumulati',
  'Interessi per banca',
  'Lordo e netto',
  'Giacenza media',
  'Liquidità libera e vincolata',
  'Tassi nel tempo',
  'Capitale per tasso',
  'Scadenze dei vincoli',
]
function YieldChart({
  start,
  data,
  days,
  events,
  now,
  year,
}: {
  start?: string
  data: Data
  days: YieldDay[]
  events: YieldEvent[]
  now: string
  year: string
}) {
  const [chart, setChart] = useState(chartTypes[0])
  const monthly = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0')).filter(
    (m) => start && m >= start.slice(0, 7),
  )
  const monthLabels = monthly.map((m) => labelDate(m + '-01', { month: 'short' }))
  const groups = group(
    days.filter((d) => d.date.startsWith(year)),
    (r) => r.date.slice(0, 7),
  )
  const deposits = monthly.map((m) => groups.get(m) ?? [])
  const actual = new Map(data.moves.filter((m) => m.yieldKey).map((m) => [m.id, m]))
  const settlements = events
    .filter((e) => !principal(e))
    .map((e) => ({
      ...e,
      date: actual.get(e.matched ?? '')?.start ?? e.date,
      sum: actual.get(e.matched ?? '')?.value ?? e.sum,
    }))
    .filter((e) => e.date.startsWith(year))
  const paid = monthly.map((m) => settlements.filter((e) => e.date.startsWith(m)))
  const dailyAverage = (rows: YieldDay[], key: 'balance' | 'free' | 'locked') =>
    Math.round(sum(rows, (r) => r[key]) / Math.max(1, new Set(rows.map((r) => r.date)).size))
  const series = (name: string, values: number[], type = 'bar', stack?: string) => ({
    name,
    type,
    data: values,
    stack,
    symbolSize: 6,
  })
  const line = (name: string, values: number[]) => series(name, values, 'line')
  const asRate = chart === chartTypes[5]
  const units = (value: number) => (asRate ? pct(value) : money(value))
  let labels = monthLabels
  let note =
    'Gli importi previsti includono le liquidazioni da riconciliare. Gli importi riconciliati usano la data e il valore effettivi.'
  let cumulative = 0
  let plots = [
    line(
      'Interessi lordi maturati',
      deposits.map((rows) => Math.round((cumulative += sum(rows, (r) => r.gross)))),
    ),
  ]
  switch (chart) {
    case chartTypes[0]:
      note = 'Maturazione lorda cumulata nel periodo, incluse le previsioni fino a dicembre.'
      break
    case chartTypes[1]: {
      const banks = new Map(data.accounts.map((a) => [a.id, a.bank || a.name]))
      const bankNames = new Set(
        settlements.filter((e) => e.kind === 'interest').map((e) => banks.get(e.source)!),
      )
      plots = Array.from(bankNames, (b) =>
        series(
          b,
          paid.map((items) =>
            sum(
              items.filter((e) => e.kind === 'interest' && banks.get(e.source) === b),
              (e) => e.sum,
            ),
          ),
          'bar',
          'banks',
        ),
      )
      break
    }
    case chartTypes[2]:
      plots = [
        series(
          'Lordo',
          paid.map((items) =>
            sum(
              items.filter((e) => e.kind === 'interest'),
              (e) => e.sum,
            ),
          ),
        ),
        series(
          'Netto dopo costi',
          paid.map((items) => sum(items, (e) => e.sum)),
        ),
      ]
      break
    case chartTypes[3]:
      plots = [
        line(
          'Giacenza media',
          deposits.map((rows) => dailyAverage(rows, 'balance')),
        ),
      ]
      note = 'Media dei saldi giornalieri del mese, incluse le proiezioni future.'
      break
    case chartTypes[4]:
      plots = [
        series(
          'Libera',
          deposits.map((rows) => dailyAverage(rows, 'free')),
          'bar',
          'total',
        ),
        series(
          'Vincolata',
          deposits.map((rows) => dailyAverage(rows, 'locked')),
          'bar',
          'total',
        ),
      ]
      note = 'Valori medi giornalieri, incluse le proiezioni future.'
      break
    case chartTypes[5]:
      plots = [
        line(
          'Tasso medio lordo',
          deposits.map((rows) => Math.round(weighted(rows) * 1000) / 1000),
        ),
      ]
      note = 'Tasso annuo lordo ponderato per il capitale remunerato in ogni giorno del mese.'
      break
    case chartTypes[6]: {
      const capital = group(
        days.filter((d) => d.date === now && d.eligible > 0),
        (r) => pct(r.rate),
      )
      labels = Array.from(capital.keys())
      plots = [
        series(
          'Capitale',
          Array.from(capital.values(), (rows) => sum(rows, (r) => r.eligible)),
        ),
      ]
      note = 'Capitale remunerato oggi per tasso medio lordo del conto, inclusi i vincoli.'
      break
    }
    case chartTypes[7]:
      plots = ['release', 'renew'].map((kind, i) =>
        series(
          i ? 'Rinnovi' : 'Svincoli',
          monthly.map((m) =>
            sum(
              events.filter((e) => e.kind === kind && e.date.startsWith(m)),
              (e) => e.sum,
            ),
          ),
          'bar',
          'unlock',
        ),
      )
      note = 'Capitale che si libera e capitale rinnovato. Sono escluse le liquidazioni degli interessi.'
  }
  return (
    <section className="panel cf-yield-body">
      <div className="between">
        <h2>Andamento {chart === chartTypes[6] ? 'di oggi' : year}</h2>
        <label>
          Grafico
          <select value={chart} onChange={(e) => setChart(e.target.value)}>
            {chartTypes.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </label>
      </div>
      {plots.length && labels.length ? (
        <Chart
          height={285}
          option={{
            grid: { containLabel: true, left: 8, right: 22, top: 15, bottom: 56 },
            tooltip: { trigger: 'axis', valueFormatter: units },
            legend: { bottom: 0, type: 'scroll' },
            xAxis: { type: 'category', data: labels, axisLabel: { hideOverlap: true } },
            yAxis: {
              type: 'value',
              splitNumber: 4,
              axisLabel: {
                formatter: (x: number) =>
                  asRate ? pct(x) : (x / 100).toLocaleString('it-IT', { notation: 'compact' }) + ' €',
              },
            },
            series: plots,
          }}
        />
      ) : (
        <p>Nessun valore per questa selezione.</p>
      )}
      <small>{note}</small>
    </section>
  )
}

function Alerts({
  data,
  now,
  rows,
  events,
  go,
}: {
  data: Data
  now: string
  rows: YieldDay[]
  events: YieldEvent[]
  go: Props['go']
}) {
  const horizon = offsetDays(now, 45)
  const alerts: { text: string; page: string }[] = []
  for (const row of rows) {
    const rates = (data.rates ?? [])
      .filter((r) => r.account === row.account)
      .sort((a, b) => a.start.localeCompare(b.start))
    const current = rates.findLast((r) => r.start <= now)
    if (!current || (current.end && current.end < now)) continue
    const next = rates.find((r) => r.start > now)
    const source = sourceName(data, row.account)
    if (current.max !== undefined && row.free > current.max)
      alerts.push({
        text: source + ' supera il massimale remunerato di ' + money(row.free - current.max) + '.',
        page: 'rates',
      })
    if (current.end && current.end <= horizon && (!next || next.start > current.end))
      alerts.push({
        text: source + ' · Condizioni in scadenza il ' + dateLabel(current.end) + '.',
        page: 'rates',
      })
    if (next && next.start <= horizon && next.rate < current.rate)
      alerts.push({
        text:
          source + ' · Dal ' + dateLabel(next.start) + ' il tasso base scenderà al ' + pct(next.rate) + '.',
        page: 'rates',
      })
  }
  for (const e of events.filter((e) => e.date >= now && (e.kind === 'release' || e.kind === 'renew'))) {
    const lock = data.locks?.find((l) => l.id === e.product)
    if (!lock) continue
    if (e.date <= horizon)
      alerts.push({
        text:
          lock.name +
          ' · ' +
          (e.kind === 'renew' ? 'Rinnovo automatico' : 'Svincolo') +
          ' il ' +
          dateLabel(e.date) +
          (e.arrival ? ' · Accredito il ' + dateLabel(e.arrival) : '') +
          '.',
        page: 'locks',
      })
    if (
      lock.notice &&
      lock.release !== 'none' &&
      !lock.exits?.some((x) => offsetDays(x.date, lock.notice) === e.date)
    ) {
      const request = offsetDays(e.date, -lock.notice - 1)
      if (request >= now && request <= horizon)
        alerts.push({
          text:
            lock.name +
            ' · Per lo svincolo prima della scadenza richiedilo entro il ' +
            dateLabel(request) +
            '.',
          page: 'locks',
        })
    }
  }
  const unsettled = events.filter((e) => !principal(e) && e.date <= now && !e.matched)
  if (unsettled.length)
    alerts.push({ text: 'Liquidazioni da verificare fino a oggi · ' + unsettled.length, page: 'interest' })
  const byId = new Map(data.moves.map((m) => [m.id, m]))
  const differences = events.filter((e) => e.matched && byId.get(e.matched)?.value !== e.sum)
  if (differences.length)
    alerts.push({
      text: 'Liquidazioni con importo diverso dalla stima · ' + differences.length,
      page: 'interest',
    })
  if (!alerts.length) return null
  return (
    <section className="panel cf-yield-body">
      <h2 className="row">
        <TriangleAlert />
        Da controllare
      </h2>
      <div className="cf-yield-section">
        {alerts.map(({ text, page }, i) => (
          <div key={i} className="cf-yield-line">
            <span className="cf-yield-main amount">{text}</span>
            <button onClick={() => go(page)}>
              Verifica <ArrowRight />
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

function EventList({
  data,
  events,
  choose,
}: {
  data: Data
  events: YieldEvent[]
  choose: (e: YieldEvent) => void
}) {
  const now = today()
  const byId = new Map(data.moves.map((m) => [m.id, m]))
  return (
    <div className="cf-yield-section">
      {!events.length && <p>Nessun evento per questa selezione.</p>}
      {events.map((e) => {
        const linked = e.matched && byId.get(e.matched)
        const description =
          e.kind === 'lock'
            ? 'Avvio vincolo'
            : e.kind === 'renew'
              ? 'Rinnovo'
              : e.kind === 'release'
                ? e.arrival
                  ? 'Disponibile dal ' + dateLabel(e.arrival)
                  : 'Capitale libero'
                : linked
                  ? 'Riconciliato'
                  : e.date <= now
                    ? 'Da verificare'
                    : 'Previsto'
        return (
          <div key={e.key} className="cf-yield-line">
            <div>
              <small>{dateLabel(e.date)}</small>
              <span className="badge">{description}</span>
            </div>
            <div className="cf-yield-main">
              <b>{e.name}</b>
              <small>
                {sourceName(data, e.source)}
                {e.source !== e.account && ' → ' + sourceName(data, e.account)}
              </small>
              {e.stampParts?.some((part) => part.securities) && <StampDetails event={e} />}
              {linked && !sameDay(e, linked) && (
                <small>
                  Stima {amount(e.sum)} · registrato il {dateLabel(linked.start)}
                </small>
              )}
            </div>
            <strong className={principal(e) ? '' : e.sum < 0 ? 'negative' : 'positive'}>
              {amount(linked ? linked.value : e.sum)}
            </strong>
            {!principal(e) && (linked || e.date <= now) && (
              <button onClick={() => choose(e)}>
                {linked ? (
                  <>
                    <CircleCheck />
                    Dettaglio
                  </>
                ) : (
                  <>
                    <Link2 />
                    Abbina liquidazione…
                  </>
                )}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Overview({
  data,
  rows,
  events,
  now,
  year,
  go,
  account,
}: {
  data: Data
  rows: YieldDay[]
  events: YieldEvent[]
  now: string
  year: string
  go: Props['go']
  account: string
}) {
  const actual = useMemo(() => project(data, now, true), [data, now])
  const booked = actual.days.filter((d) => !account || d.account === account)
  const days = booked.filter((d) => d.date >= now.slice(0, 4) + '-01-01')
  const current = days.filter((d) => d.date === now)
  const capital = sum(current, (r) => r.eligible)
  const byKey = new Map(events.map((e) => [e.key, e]))
  const posted = data.moves.filter(
    (m) =>
      m.yieldKey &&
      byKey.has(m.yieldKey) &&
      m.start.startsWith(now.slice(0, 4)) &&
      m.start <= now &&
      m.status !== 'cancelled' &&
      m.status !== 'planned',
  )
  const receipts = sum(
    posted.filter((m) => byKey.get(m.yieldKey!)?.kind === 'interest'),
    (m) => m.value,
  )
  const costs = -sum(
    posted.filter((m) => byKey.get(m.yieldKey!)?.kind !== 'interest'),
    (m) => m.value,
  )
  const exposure =
    sum(days, (d) => Math.max(0, d.balance)) / Math.max(1, new Set(days.map((r) => r.date)).size)
  const expected = sum(
    events.filter((e) => !principal(e) && e.date > now && e.date <= yearAhead(now) && !e.matched),
    (e) => e.sum,
  )
  return (
    <>
      <div className="cf-yield-metrics metric-grid">
        <Metric
          label="Capitale remunerato"
          value={money(capital)}
          detail={'Tasso lordo ponderato oggi · ' + pct(weighted(current))}
        />
        <Metric
          label="Capitale non remunerato"
          value={money(sum(current, (d) => Math.max(0, d.balance - d.eligible)))}
          detail="Oggi, esclusi i saldi negativi"
        />
        <Metric
          label="Interessi maturati"
          value={money(Math.round(sum(days, (d) => d.gross)))}
          detail="Lordi da inizio anno, sui saldi effettivi"
        />
        <Metric
          label="Netto da liquidare"
          value={money(Math.round(sum(current, (d) => d.accrued)))}
          detail="Include le liquidazioni da verificare"
        />
        <Metric
          label="Interessi incassati"
          value={money(receipts)}
          detail="Accrediti lordi riconciliati da gennaio"
        />
        <Metric label="Ritenute e costi" value={money(costs)} detail="Addebiti riconciliati da gennaio" />
        <Metric
          label="Netto incassato"
          value={money(receipts - costs)}
          detail={
            exposure > 0
              ? 'Da gennaio · ' +
                pct((100 * (receipts - costs)) / exposure) +
                ' sulla giacenza media positiva'
              : 'Da gennaio, dopo costi e imposte'
          }
        />
        <Metric
          label="Netto atteso"
          value={money(expected)}
          detail="Prossimi 12 mesi, dopo costi e imposte"
        />
      </div>
      <div className="grid2">
        <YieldChart
          start={cashStart(data, account)}
          data={data}
          days={[...booked, ...rows.filter((d) => d.date > now)]}
          events={events}
          now={now}
          year={year}
        />
        <section className="panel cf-yield-body">
          <h2>Capitale per conto oggi</h2>
          <div className="cf-yield-section">
            {current.map((r) => (
              <div key={r.account} className="cf-yield-line">
                <div className="cf-yield-main">
                  <b>{sourceName(data, r.account)}</b>
                  <small>
                    Libero {amount(r.free)} · Vincolato {amount(r.locked)}
                  </small>
                  <small>
                    Remunerato {amount(r.eligible)} · Tasso medio {pct(r.rate)}
                  </small>
                </div>
                <strong>{amount(r.balance)}</strong>
              </div>
            ))}
            {!current.length && <p>Nessun conto attivo oggi.</p>}
          </div>
          <button onClick={() => go('simulator')}>
            Simula un vincolo <ArrowRight />
          </button>
        </section>
      </div>
      <section className="panel cf-yield-body">
        <h2>Quanto sarà disponibile?</h2>
        <p>
          La prima cifra include i flussi previsti e gli svincoli già programmati. La seconda indica il
          capitale originario aggiuntivo richiedibile oggi, al lordo dei costi di uscita.
        </p>
        <div className="cf-yield-section">
          {[7, 30, 90, 365].map((n) => {
            const date = n === 365 ? yearAhead(now) : offsetDays(now, n)
            const free = sum(
              rows.filter((d) => d.date === date),
              (d) => d.free,
            )
            const optional = sum(
              (data.locks ?? []).filter(
                (l) =>
                  (!account || l.account === account) &&
                  (l.opening?.date ?? l.start) <= now &&
                  l.end > date &&
                  l.release !== 'none' &&
                  l.notice <= n &&
                  offsetDays(now, l.notice) > l.start &&
                  !l.exits?.some((x) => x.date >= now || offsetDays(x.date, l.notice) > now),
              ),
              (l) =>
                openingState(l).original -
                sum(
                  (l.exits ?? []).filter((e) => !l.opening || offsetDays(e.date, l.notice) >= l.opening.date),
                  (e) => e.value,
                ),
            )
            return (
              <div key={n} className="cf-yield-line">
                <div className="cf-yield-main">
                  <b>{n === 365 ? '12 mesi' : n + ' giorni'}</b>
                  <small>{dateLabel(date)}</small>
                </div>
                <div>
                  Libero {amount(free)}
                  <small>Su richiesta +{amount(optional)}</small>
                </div>
              </div>
            )
          })}
        </div>
      </section>
      <Alerts data={data} now={now} rows={current} events={events} go={go} />
    </>
  )
}

export function Returns(props: Props) {
  const order = useListOrder()
  const { data, go, page, save } = props
  const now = today()
  const [account, setAccount] = useState('')
  const [year, setYear] = useState(now.slice(0, 4))
  const [status, setStatus] = useState('')
  const [event, choose] = useState<YieldEvent>()
  const overview = page === 'returns',
    maturities = page === 'maturities'
  const through = [year + '-12-31', yearAhead(now)].sort().at(-1)!
  const projection = useMemo(() => project(data, through), [data, through])
  const events = projection.events.filter((e) => !account || account === e.source).sort(byDate)
  const rows = projection.days.filter((d) => !account || account === d.account)
  const byId = new Map(data.moves.map((m) => [m.id, m]))
  const selected = events.filter(
    (e) =>
      (maturities ? principal(e) || e.stampParts?.some((part) => part.securities) : !principal(e)) &&
      e.date.startsWith(year) &&
      (status === 'future'
        ? e.date > now
        : status === 'past'
          ? e.date <= now
          : status === 'pending'
            ? !e.matched && e.date <= now
            : status === 'settled'
              ? !!e.matched
              : status === 'difference'
                ? !!e.matched && byId.get(e.matched)?.value !== e.sum
                : true),
  )
  const keys = new Set(projection.events.filter((e) => e.matched).map((e) => e.key))
  const orphans = data.moves.filter(
    (m) => m.yieldKey && m.start <= now && !keys.has(m.yieldKey) && (!account || m.account === account),
  )
  const canConfigure = data.accounts.some((a) => a.kind !== 'cash' && !a.archived)
  const configured = hasYield(data)
  const years = new Set([
    year,
    now.slice(0, 4),
    ...data.accounts.map((a) => a.start.slice(0, 4)),
    ...(data.locks ?? []).map((l) => (l.renewUntil || l.end).slice(0, 4)),
    ...(data.rates ?? []).map((r) => (r.end || r.start).slice(0, 4)),
  ])
  const first = Math.min(...Array.from(years, Number))
  const last = Math.max(...Array.from(years, Number), +now.slice(0, 4) + 10)
  return (
    <div className="cf-yields stack" key={page}>
      {!canConfigure && (
        <AccountNotice onOpen={() => go('accounts')}>
          Per configurare i rendimenti, aggiungi o riattiva un conto corrente o un conto deposito.
        </AccountNotice>
      )}
      <div className="between">
        <div className="row">
          <label>
            Conto di origine
            <select
              disabled={!data.accounts.length}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            >
              <option value="">{data.accounts.length ? 'Tutti i conti' : 'Nessun conto'}</option>
              {order('accounts', data.accounts).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {overview ? 'Anno del grafico' : 'Anno di scadenza'}
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              {Array.from({ length: last - first + 1 }, (_, i) => (
                <option key={last - i}>{last - i}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <button onClick={() => go('rates')}>
            <Percent />
            Condizioni
          </button>
          <button onClick={() => go('locks')}>
            <CalendarCheck />
            Vincoli
          </button>
          {overview && (
            <button className="primary" onClick={() => go('interest')}>
              Liquidazioni <ArrowRight />
            </button>
          )}
        </div>
      </div>
      {!configured && canConfigure && (
        <section className="panel stack">
          <h2>Inizia dalle condizioni del conto</h2>
          <p>
            Configura il tasso sulla giacenza, un bollo o un vincolo per vedere gli interessi e le date di
            accredito.
          </p>
          <button className="primary" onClick={() => go('rates')}>
            Configura remunerazione
          </button>
        </section>
      )}
      {overview ? (
        <Overview data={data} rows={rows} events={events} year={year} now={now} go={go} account={account} />
      ) : (
        <>
          <section className="panel cf-yield-body">
            <div className="between">
              <h2>
                {maturities ? 'Movimenti di capitale e bollo titoli' : 'Liquidazioni'} · {year}
              </h2>
              <label>
                Stato
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Tutti</option>
                  {!maturities && (
                    <>
                      <option value="pending">Da verificare</option>
                      <option value="settled">Riconciliati</option>
                      <option value="difference">Importo diverso dalla stima</option>
                    </>
                  )}
                  {maturities && <option value="past">Fino a oggi</option>}
                  <option value="future">Futuri</option>
                </select>
              </label>
            </div>
            <p>
              {maturities
                ? 'Il bollo sui titoli viene addebitato sul conto collegato al portafoglio. Un vincolo riduce il capitale libero. Alla scadenza il capitale si libera o viene rinnovato, senza generare un’entrata.'
                : 'Verifica le singole voci con l’estratto conto della banca. La registrazione sostituisce la previsione senza duplicarla.'}
            </p>
            {!maturities && (
              <div className="between">
                <b>Netto per le scadenze selezionate</b>
                <strong>
                  {amount(sum(selected, (e) => (e.matched ? (byId.get(e.matched)?.value ?? e.sum) : e.sum)))}
                </strong>
              </div>
            )}
            <EventList data={data} events={selected} choose={choose} />
          </section>
          {!maturities && orphans.length > 0 && (
            <section className="panel cf-yield-body">
              <h2>Movimenti senza previsione corrispondente</h2>
              <p>
                Verifica i collegamenti dopo la modifica delle condizioni. Scollegare un movimento lo mantiene
                nello storico.
              </p>
              {orphans.map((m) => (
                <div key={m.id} className="between">
                  <span>
                    {dateLabel(m.start)} · {m.name} {amount(m.value)}
                  </span>
                  <button
                    onClick={() =>
                      save({
                        ...data,
                        moves: data.moves.map((x) => (m.id === x.id ? { ...x, yieldKey: undefined } : x)),
                      })
                    }
                  >
                    Scollega movimento
                  </button>
                </div>
              ))}
            </section>
          )}
          {event && <Settlement data={data} save={save} event={event} close={() => choose(undefined)} />}
        </>
      )}
    </div>
  )
}
