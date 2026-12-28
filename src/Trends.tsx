import { cashStart, observedFrom } from './monitoring'
import { useState, useMemo } from 'react'
import { Chart } from './ui'
import { chartText } from './ReportChart'
import { indicators } from './indicators'
import { today, money, shift, onDay } from './model'
import { pretty } from './MoveForm'
import type { Props } from './types'
const pct = (n?: number) =>
  n === undefined ? '—' : n.toLocaleString('it-IT', { style: 'percent', maximumFractionDigits: 1 })
export function Trends({ data, go }: Props) {
  const since = cashStart(data)
  const firstMonth = since?.slice(0, 7)
  const [month, select] = useState(observedFrom(shift(today().slice(0, 7), -1), firstMonth))
  const [essential, mark] = useState<string[]>([])
  const [rate, set] = useState('')
  const to = month === today().slice(0, 7) ? today() : onDay(month, 31)
  const r = useMemo(() => indicators(data, to), [data, to])
  const inflation = Number(rate.replace(',', '.')) / 100
  const real = rate.trim() !== '' && Number.isFinite(inflation) && inflation >= -0.5 && inflation <= 1
  const { legend, yAxis, axisLabel } = chartText()
  const points = r.series.slice(12).filter((p) => p.date >= r.observed)
  const inFlows = [
    ...r.sources.map((s) => ({ name: '＋ ' + s.name, value: s.value })),
    { name: 'Vendite ETF', value: r.sales },
    { name: 'Disavanzo', value: -r.available },
    ...r.split.filter((s) => s.value < 0).map((s) => ({ name: 'Rimborsi ' + s.name, value: -s.value })),
  ].filter((s) => s.value > 0)
  const outFlows = [
    ...r.split.map((s) => ({ name: '− ' + s.name, value: s.value })),
    { name: 'Acquisti ETF', value: r.purchases },
    { name: 'Residuo', value: r.available },
  ].filter((s) => s.value > 0)
  const center = 'Disponibilità'
  const links = [
    ...inFlows.map((s) => ({ source: s.name, target: center, value: s.value })),
    ...outFlows.map((s) => ({ source: center, target: s.name, value: s.value })),
  ]
  const graph = (
    series: { name: string; type: string; data: (number | null)[] }[],
    names = points.map((p) => p.key.slice(-2) + '/' + p.key.slice(2, 4)),
  ) => (
    <Chart
      option={{
        animation: false,
        legend,
        yAxis,
        xAxis: { type: 'category', data: names, axisLabel },
        grid: { left: 4, right: 10, bottom: 40, top: 15, containLabel: true },
        tooltip: {
          trigger: 'axis',
          valueFormatter: (x: number | null) => (x === null ? '—' : money(Math.round(x * 100))),
        },
        series,
      }}
    />
  )
  const columns = (labels: string[], values: number[]) => (
    <div className="stack">
      {labels.map((n, i) => (
        <div className="between" key={n}>
          <span>{n}</span>
          <b className="amount">{money(values[i])}</b>
        </div>
      ))}
    </div>
  )
  if (!data.accounts.length)
    return (
      <section className="panel stack">
        Per calcolare gli indicatori, aggiungi il primo conto.
        <button onClick={() => go('accounts')}>Vai ai conti</button>
      </section>
    )
  if (since && since > today()) return <section className="panel">Monitoraggio dal {pretty(since)}.</section>
  return (
    <div className="stack archive-view">
      <div className="panel between">
        <div>
          <h2>{r.observed > r.from ? 'Consuntivi dal primo conto' : 'Dodici mesi di consuntivi'}</h2>
          <p>
            {pretty(r.observed)} – {pretty(to)} · Solo movimenti confermati
          </p>
        </div>
        <label>
          Fino al mese
          <input
            type="month"
            value={month}
            min={firstMonth ?? '1902-01'}
            max={today().slice(0, 7)}
            onChange={(e) => {
              const m = e.target.value
              if (m >= (firstMonth ?? '1902-01') && m <= today().slice(0, 7)) select(m)
            }}
          />
        </label>
        <button onClick={() => go('reports', 'flows')}>Flussi dell’anno in corso</button>
      </div>
      {r.observed > r.from && (
        <p className="alert">Storico parziale. Primo conto dal {pretty(r.observed)}.</p>
      )}
      <div className="grid4 metric-grid">
        {['Entrate', 'Spese nette', 'Tasso di risparmio', 'Spesa al giorno'].map((title, i) => (
          <div key={title} className="panel stack">
            <small>{title}</small>
            <h2 className="amount">
              {[money(r.yearly.earned), money(r.yearly.spent), pct(r.yearly.rate), money(r.perDay)][i]}
            </h2>
          </div>
        ))}
      </div>
      {!!links.length && (
        <section className="panel stack">
          <h2>Destinazione delle entrate</h2>
          <p>
            Le compravendite di ETF sono distinte dalle spese. Il residuo misura il risparmio dopo gli
            investimenti. I pagamenti con carta contano alla data di acquisto.
          </p>
          <Chart
            height={Math.max(290, Math.max(inFlows.length, outFlows.length) * 30)}
            option={{
              tooltip: { valueFormatter: (x: number) => money(x) },
              series: [
                {
                  type: 'sankey',
                  draggable: false,
                  layoutIterations: 0,
                  nodeWidth: 9,
                  nodeGap: 12,
                  left: 5,
                  right: 5,
                  data: [
                    ...inFlows,
                    { name: center, label: { show: false } },
                    ...outFlows.map((s) => ({ ...s, label: { position: 'left' } })),
                  ],
                  links,
                  label: { color: axisLabel.color, width: 105, overflow: 'truncate' },
                  lineStyle: { color: 'gradient', opacity: 0.35 },
                },
              ],
            }}
          />
          <div className="between">
            <span>
              Acquisti ETF <b className="amount">{money(r.purchases)}</b>
            </span>
            <span>
              Vendite ETF <b className="amount">{money(r.sales)}</b>
            </span>
            <span>
              Residuo <b className="amount">{money(r.available)}</b>
            </span>
          </div>
        </section>
      )}
      <section className="panel stack">
        <h2>Spese e risparmio mensile</h2>
        {graph([
          { name: 'Spesa netta', type: 'bar', data: points.map((p) => p.spent / 100) },
          { name: 'Costi fissi', type: 'line', data: points.map((p) => p.fixed / 100) },
          { name: 'Risparmio', type: 'line', data: points.map((p) => (p.earned - p.spent) / 100) },
        ])}
        <details>
          <summary>Confronto con l’anno precedente</summary>
          {r.comparable ? (
            <p className="amount">
              Entrate {money(r.prior.earned)} · Spese {money(r.prior.spent)} · Risparmio {pct(r.prior.rate)}
            </p>
          ) : (
            <p>Servono due anni di storico.</p>
          )}
          {points.map((p) => (
            <div key={p.key} className="between">
              <span>{p.key}</span>
              <span className="amount">
                {money(p.earned - p.spent)} · {pct(p.rate)}
              </span>
            </div>
          ))}
        </details>
      </section>
      <div className="grid2">
        <section className="panel stack">
          <h2>Spesa media mensile</h2>
          <p>Mesi interi precedenti a quello selezionato</p>
          {r.averages.map((v, i) => (
            <div className="between" key={i}>
              <span>{[3, 6, 12][i]} mesi</span>
              <b className="amount">{v === undefined ? 'Storico parziale' : money(v)}</b>
            </div>
          ))}
          <h3>Costo delle spese fisse comparabili</h3>
          <b className="amount">{pct(r.personal)}</b>
          <small>
            Stima della variazione media a frequenza costante. Richiede almeno due addebiti per periodo con
            stessa categoria, descrizione ed esercente. I consumi possono variare.
          </small>
          {!!r.matched.length && (
            <details>
              <summary>Voci confrontate</summary>
              {r.matched.join(' · ')}
            </details>
          )}
        </section>
        <section className="panel stack">
          <h2>Come sono classificate le spese</h2>
          {columns(['Fisse', 'Variabili', 'Discrezionali', 'Senza tipo'], r.byCost)}
          <small>La classificazione dipende dal tipo indicato nel movimento.</small>
          {!!r.split.length && (
            <details>
              <summary>Quali spese consideri essenziali?</summary>
              <p>Seleziona le categorie per questo confronto temporaneo.</p>
              {r.split.map((s) => (
                <label key={s.name} className="cf-widget-toggle">
                  <input
                    type="checkbox"
                    checked={essential.includes(s.name)}
                    onChange={() =>
                      mark(
                        essential.includes(s.name)
                          ? essential.filter((a) => a !== s.name)
                          : [...essential, s.name],
                      )
                    }
                  />
                  {s.name}
                </label>
              ))}
              {columns(
                ['Essenziali', 'Altre spese'],
                [true, false].map((flag) =>
                  r.split.filter((s) => essential.includes(s.name) === flag).reduce((n, s) => n + s.value, 0),
                ),
              )}
            </details>
          )}
        </section>
        <section className="panel stack">
          <h2>Dipendenza dalle entrate</h2>
          {!r.sources.length && <p>Nessuna entrata.</p>}
          {r.sources.map((s, i) => (
            <div className="between" key={i}>
              <span>{s.name}</span>
              <b className="amount">
                {pct(s.value / r.yearly.earned)} · {money(s.value)}
              </b>
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Spese per giorno della settimana</h2>
          {graph(
            [{ name: 'Spese nette', type: 'bar', data: r.weekdays.map((v) => v / 100) }],
            ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'],
          )}
        </section>
      </div>
      <section className="panel stack">
        <h2>Potere d’acquisto del patrimonio</h2>
        <label>
          Inflazione annua ipotizzata (%)
          <input
            inputMode="decimal"
            placeholder="Es. 2,0"
            value={rate}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {rate && !real && <p role="alert">Indica una percentuale da −50 a 100.</p>}
        <small>Il valore reale è espresso in euro del primo mese del grafico.</small>
        {graph([
          { name: 'Nominale', type: 'line', data: points.map((p) => p.net / 100) },
          ...(real
            ? [
                {
                  name: 'Reale',
                  type: 'line',
                  data: points.map((p, i) => p.net / 100 / Math.pow(1 + inflation, i / 12)),
                },
              ]
            : []),
        ])}
      </section>
    </div>
  )
}
