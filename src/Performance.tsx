import { useListOrder } from './ListOrderControl'
import { useMemo, useState } from 'react'
import { Chart, PrivateInput } from './ui'
import { chartText } from './ReportChart'
import { book, emptyInvest } from './invest'
import { cents, money, onDay, shift, today } from './model'
import { allocate, performanceSeries } from './performanceMath'
import type { Props } from './types'
import './performance.css'

const periods = { '1M': 1, '3M': 3, '6M': 6, YTD: 0, '1A': 12, '3A': 36, '5A': 60, MAX: -1 }
const format = new Intl.NumberFormat('it-IT', {
  style: 'percent',
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})
const pct = (n?: number) => (n === undefined ? '—' : format.format(n))
const dateLabel = (d: string) => d.split('-').reverse().join('/')
const monthNames = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic']

export function Performance({ data, go }: Props) {
  const order = useListOrder()
  const [period, setPeriod] = useState<keyof typeof periods>('MAX')
  const [benchmark, compare] = useState('')
  const invest = data.invest ?? emptyInvest()
  const to = today()
  const start = invest.trades.reduce((d, t) => (t.date < d ? t.date : d), to)
  const requested =
    period === 'MAX'
      ? start
      : period === 'YTD'
        ? to.slice(0, 4) + '-01-01'
        : onDay(shift(to.slice(0, 7), -periods[period]), +to.slice(8))
  const from = requested > start ? requested : start
  const report = useMemo(() => performanceSeries(invest, from, to, benchmark), [invest, from, to, benchmark])
  if (!invest.trades.some((t) => t.date <= to))
    return (
      <section className="panel stack">
        <h2>Performance del portafoglio</h2>
        <p>Inserisci una posizione iniziale o un acquisto per seguire i rendimenti.</p>
        <button onClick={() => go('trades')}>Vai alle operazioni</button>
      </section>
    )
  const { legend, axisLabel, yAxis } = chartText()
  const { points, months } = report
  const metrics = [
    ['Rendimento (TWR)', pct(report.twr)],
    ['Annualizzato (XIRR)', pct(report.xirr)],
    ['Calo massimo', pct(report.drawdown)],
  ]
  const hasValue = points.some((p) => p.value !== undefined)
  const chart = {
    legend,
    yAxis: { ...yAxis, scale: true },
    animation: false,
    grid: { left: 4, right: 12, bottom: 42, top: 15, containLabel: true },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => (v == null ? '—' : money(v * 100)) },
    xAxis: { type: 'category', axisLabel, data: points.map((p) => dateLabel(p.date)) },
    series: ['Valore titoli', 'Base + flussi netti'].map((name, i) => ({
      name,
      type: 'line',
      showSymbol: points.length < 3,
      areaStyle: i ? undefined : { opacity: 0.1 },
      lineStyle: { type: i ? 'dashed' : 'solid', width: i ? 2 : 3 },
      data: points.map((p) => {
        const v = i ? p.contributions : p.value
        return v === undefined ? null : v / 100
      }),
    })),
  }
  return (
    <div className="stack perf">
      <section className="panel stack">
        <div className="between">
          <div>
            <h2>Tutti i portafogli</h2>
            <p>
              {dateLabel(from)} – {dateLabel(to)}
            </p>
          </div>
          <div className="row perf-range" role="group" aria-label="Periodo">
            {(Object.keys(periods) as (keyof typeof periods)[]).map((k) => (
              <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>
                {k}
              </button>
            ))}
          </div>
        </div>
        <div className="grid3 metric-grid">
          {metrics.map(([label, value]) => (
            <div key={label} className="perf-kpi">
              <p>{label}</p>
              <strong className="amount">{value}</strong>
            </div>
          ))}
        </div>
        {hasValue && <Chart option={chart} />}
        <p>
          La base è il valore di mercato iniziale. I flussi aggiungono acquisti e costi e sottraggono vendite
          e dividendi lordi.
        </p>
        {metrics.some(([, v]) => v === '—') && (
          <div className="between">
            <p>
              Per i rendimenti servono prezzi alle date rilevanti e almeno due valutazioni. L’XIRR richiede un
              anno di flussi con un risultato univoco. Per il calo massimo servono prezzi almeno settimanali.
            </p>
            <button onClick={() => go('quotes')}>Controlla le quotazioni</button>
          </div>
        )}
      </section>
      <div className="grid2">
        <section className="panel stack">
          <h2>Costi e incassi del periodo</h2>
          {[
            ['Dividendi netti', report.dividends],
            ['Commissioni', report.fees],
            ['Imposte registrate', report.tax],
          ].map(([label, v]) => (
            <div className="between" key={label}>
              <span>{label}</span>
              <b className="amount">{money(+v)}</b>
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Confronto con un titolo</h2>
          {invest.instruments.length > 1 ? (
            <>
              <label>
                Riferimento
                <select value={benchmark} onChange={(e) => compare(e.target.value)}>
                  <option value="">Scegli uno strumento</option>
                  {order('instruments', invest.instruments).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.ticker} · {i.market} · {i.name}
                    </option>
                  ))}
                </select>
              </label>
              {benchmark && (
                <div className="between">
                  <span>Variazione del prezzo in euro</span>
                  <strong className="amount">{pct(report.benchmarkReturn)}</strong>
                </div>
              )}
              <p>
                Confronto sullo stesso periodo, senza dividendi del riferimento. Servono quotazioni all’inizio
                e alla fine.
              </p>
            </>
          ) : (
            <>
              <p>Aggiungi un secondo strumento e le sue quotazioni, anche senza acquistarlo.</p>
              <button onClick={() => go('instruments')}>Vai agli strumenti</button>
            </>
          )}
        </section>
      </div>
      <section className="panel stack">
        <h2>Rendimenti mensili</h2>
        <p>
          TWR al netto di commissioni e imposte registrate. Il primo e l’ultimo mese possono essere parziali.
        </p>
        {[...new Set([...months.keys()].map((m) => m.slice(0, 4)))].reverse().map((year) => (
          <div key={year}>
            <h3>{year}</h3>
            <div className="perf-months">
              {monthNames.map((name, i) => {
                const factor = months.get(year + '-' + String(i + 1).padStart(2, '0'))
                const gain = factor === undefined ? undefined : factor - 1
                return (
                  <div
                    className={'amount ' + (gain ? (gain > 0 ? 'perf-gain' : 'perf-loss') : '')}
                    key={name}
                  >
                    <span>{name}</span>
                    <b>{pct(gain)}</b>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
        <details>
          <summary>Come leggere i dati</summary>
          <p>
            Il TWR concatena i rendimenti tra le valutazioni, con acquisti a inizio giornata e vendite,
            dividendi e costi a fine giornata. Il calo massimo misura la perdita dal picco su questa serie.
            L’XIRR tiene conto di importi e date dei flussi su base 365. I prezzi restano validi per sette
            giorni. Il trattino indica un dato non calcolabile.
          </p>
        </details>
      </section>
    </div>
  )
}

const weight = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 2 }).format

export function Rebalance({ data, go }: Props) {
  const [input, setInput] = useState('500')
  const [targets, setTargets] = useState(new Map<string, string>())
  const invest = data.invest ?? emptyInvest()
  const positions = book(invest, today())
  const classes = [...new Set(invest.instruments.map((i) => i.assetClass))]
  if (!classes.length)
    return (
      <section className="panel stack">
        <h2>Simula un versamento</h2>
        <p>
          Aggiungi gli strumenti e le rispettive classi di attività per impostare la ripartizione desiderata.
        </p>
        <button onClick={() => go('instruments')}>Vai agli strumenti</button>
      </section>
    )
  const values = classes.map((name) =>
    positions
      .filter((p) => invest.instruments.find((i) => i.id === p.instrument)?.assetClass === name)
      .reduce((sum, p) => sum + p.value, 0),
  )
  const total = values.reduce((a, b) => a + b, 0)
  const deposit = cents(input)
  const percentages = classes.map(
    (name, i) =>
      targets.get(name) ??
      String((Math.floor(10000 / classes.length) + (i < 10000 % classes.length ? 1 : 0)) / 100),
  )
  const weights = percentages.map((p) => (/^\d{1,3}([.,]\d{1,2})?$/.test(p) ? cents(p) : NaN))
  const sum = weights.reduce((a, b) => a + b, 0)
  const amounts = deposit <= 1e13 ? allocate(values, weights, deposit) : undefined
  return (
    <section className="panel stack perf">
      <h2>Simula un versamento</h2>
      <p>
        Imposta le percentuali obiettivo per tutti i portafogli. La simulazione distribuisce il versamento in
        proporzione agli scostamenti sotto obiettivo, senza vendite, arrotondamenti a quote intere o
        commissioni. I valori sono temporanei e si azzerano quando lasci la pagina.
      </p>
      {positions.some((p) => p.quantity && !p.quoteDate) && (
        <p>Per le posizioni senza quotazioni viene usato il costo di carico.</p>
      )}
      <div className="between">
        <label>
          Versamento (€)
          <PrivateInput
            className="amount"
            inputMode="decimal"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <div>
          Valore attuale <strong className="amount">{money(total)}</strong>
        </div>
      </div>
      {!amounts && (
        <p role="alert">
          {!Number.isSafeInteger(deposit) || deposit < 0 || deposit > 1e13
            ? 'Verifica l’importo del versamento.'
            : 'Le percentuali devono sommare al 100%.'}{' '}
          {Number.isFinite(sum) && (
            <>
              Totale <span className="amount">{weight(sum / 10000)}</span>
            </>
          )}
        </p>
      )}
      {classes.map((name, i) => (
        <div className="perf-target" key={name}>
          <div>
            <h3>{name}</h3>
            <span className="amount">
              {money(values[i])} · {weight(total ? values[i] / total : 0)}
            </span>
          </div>
          <label>
            Obiettivo {name} (%)
            <PrivateInput
              className="amount"
              inputMode="decimal"
              value={percentages[i]}
              onChange={(e) => setTargets(new Map(targets).set(name, e.target.value))}
            />
          </label>
          <div>
            <p>Da versare</p>
            <b className="amount">{amounts ? money(amounts[i]) : '—'}</b>
          </div>
          <div>
            <p>Peso finale</p>
            <b className="amount">
              {amounts && total + deposit ? weight((values[i] + amounts[i]) / (total + deposit)) : '—'}
            </b>
          </div>
        </div>
      ))}
    </section>
  )
}
