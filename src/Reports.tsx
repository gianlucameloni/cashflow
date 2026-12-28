import { useListOrder } from './ListOrderControl'
import { replaceOrAppend } from './financeOps'
import { cashStart, observedFrom } from './monitoring'
import { useState, useMemo } from 'react'
import { Bookmark, Trash2 } from 'lucide-react'
import type { Entry, Props } from './types'
import { entries, today, money } from './model'
import { DraftActions, Modal } from './ui'
import { charts, ReportChart } from './ReportChart'
import {
  comparePeriod,
  dayCount,
  offsetDays,
  offsetMonth,
  periodRange,
  group,
  spend,
  income,
  matches,
  sum,
  splitEntries,
  within,
} from './analytics'

const keys = [
  'Categoria',
  'Sottocategoria',
  'Esercente',
  'Strumento',
  'Tipo di spesa',
  'Ricorrenza',
  'Tag',
  'Anno',
]
const tags = (values: string[]) => Array.from(new Set(values.filter(Boolean))).sort()
const cost = { fixed: 'Fissa', variable: 'Variabile', optional: 'Discrezionale' }
const percent = (n: number) => (n * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%'
const ranges = [
  'Mese',
  'Trimestre',
  'Semestre',
  'Anno',
  'Ultimi 30 giorni',
  'Ultimi 90 giorni',
  'Ultimi 180 giorni',
  'Ultimi 365 giorni',
  'Da inizio anno',
  'Personalizzato',
]
const display = (d: string) => d.split('-').reverse().join('/')
function preset(key: string, month: string) {
  const end = today()
  if (key.startsWith('Ultimi')) return { from: offsetDays(end, 1 - Number(key.split(' ')[1])), to: end }
  if (key === 'Da inizio anno') return { from: end.slice(0, 4) + '-01-01', to: end }
  const size = key === 'Trimestre' ? 3 : key === 'Semestre' ? 6 : key === 'Anno' ? 12 : 1
  const start = offsetMonth(month, -((+month.slice(5) - 1) % size))
  return { from: start + '-01', to: periodRange(offsetMonth(start, size - 1)).to }
}

export function Reports({ page, data, month, save, focusAccount }: Props) {
  const merchants = page === 'merchants'
  const [f, set] = useState<Record<string, string>>({
    mode: 'Da inizio anno',
    ...preset('Da inizio anno', month),
    chart: merchants ? 'Composizione' : focusAccount === 'flows' ? 'Flussi' : 'Andamento',
    group: merchants ? 'Esercente' : 'Categoria',
  })
  const [detail, show] = useState<{ name: string; lines: Entry[] }>()
  const [naming, ask] = useState(false)
  const [saved, choose] = useState('')
  const open = (name: string, lines: Entry[]) =>
    show({ name, lines: [...lines].sort((a, b) => b.date.localeCompare(a.date)) })
  const change = (patch: Record<string, string>) => {
    set({ ...f, ...patch })
    choose('')
  }
  const valid =
    f.from >= '1901-01-01' &&
    f.to <= '2199-12-31' &&
    f.from <= f.to &&
    [f.from, f.to].every((s) => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)))
  const range = valid ? { from: f.from, to: f.to } : preset('Mese', month)
  const since = cashStart(data, f.instrument)
  const observed = { ...range, from: observedFrom(range.from, since) }
  const beforeStart = since && range.to < since
  const prev = comparePeriod(range, f.chart === 'Confronto annuale' || f.prev === 'Anno precedente')
  const comparable = !!since && prev.from >= since
  const merchantsFilter = tags(data.moves.map((m) => m.merchant ?? ''))
  const tagFilter = tags(data.moves.flatMap((m) => m.tags ?? []))
  const order = useListOrder()
  const instruments = [...order('accounts', data.accounts), ...order('cards', data.cards)]
  const instrument = (id: string) => instruments.find((a) => a.id === id)?.name ?? 'Altro'
  const base = useMemo(
    () =>
      splitEntries(
        entries(data, prev.from, range.to > today() ? today() : range.to).filter(
          (e) => e.item.status !== 'planned',
        ),
      ),
    [data, prev.from, range.to],
  )
  const filtered = base.filter(
    ({ item: m }) =>
      (!f.category || matches(m.category, f.category)) &&
      (!f.instrument || m.account === f.instrument) &&
      (!f.merchant || m.merchant === f.merchant) &&
      (!f.tag || m.tags?.includes(f.tag)) &&
      (!f.cost || (m.cost && f.cost === cost[m.cost])) &&
      (!f.frequency || !!m.frequency === (f.frequency === 'Ricorrente')),
  )
  const all = within(filtered, observed)
  const old = comparable ? within(filtered, prev) : []
  const by = ({ item: m, date }: Entry) =>
    ({
      Categoria: m.category.split(' / ')[0],
      Sottocategoria: m.category,
      Esercente: m.merchant,
      Strumento: instrument(m.account),
      'Tipo di spesa': m.cost ? cost[m.cost] : '',
      Ricorrenza: m.frequency ? 'Ricorrente' : 'Occasionale',
      Tag: m.tags?.join(', '),
      Anno: date.slice(0, 4),
    })[f.group] || 'Senza indicazione'
  const groups = group(all, by)
  const oldGroups = group(old, by)
  const rows = Array.from(new Set([...groups.keys(), ...oldGroups.keys()]), (name) => {
    const lines = groups.get(name) ?? []
    const amount = sum(lines, spend)
    const previous = sum(oldGroups.get(name) ?? [], spend)
    return { name, lines, amount, previous, delta: amount - previous }
  }).sort((a, b) => (f.order === 'Aumento' ? b.delta - a.delta : b.amount - a.amount))
  const earned = sum(all, income),
    spent = sum(all, spend)
  const days =
    beforeStart || observed.from > today()
      ? 0
      : dayCount({ ...observed, to: range.to > today() ? today() : range.to })
  const field = (title: string, key: string, options: string[], any = true) => (
    <label>
      {title}
      <select
        disabled={!options.length && !f[key]}
        value={f[key] ?? ''}
        onChange={(e) => change({ [key]: e.target.value })}
      >
        {any && <option value="">{options.length || f[key] ? 'Tutti' : 'Nessun dato'}</option>}
        {f[key] && !options.includes(f[key]) && <option>{f[key]}</option>}
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
  const unusual = all.filter((e) => spend(e) > 0).sort((a, b) => spend(a) - spend(b))
  const median = spendOrZero(unusual[Math.floor(unusual.length / 2)])
  const spikes = unusual.length >= 5 ? unusual.filter((e) => spend(e) > median * 3) : []
  const compared = sum(old, spend)
  return (
    <div className="stack">
      <section className="panel stack">
        <div className="cf-filters cf-period">
          <label>
            Periodo
            <select
              value={f.mode}
              onChange={(e) =>
                change({
                  mode: e.target.value,
                  ...(e.target.value === 'Personalizzato' ? {} : preset(e.target.value, month)),
                })
              }
            >
              {ranges.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            Dal
            <input
              type="date"
              min="1901-01-01"
              max="2199-12-31"
              value={f.from}
              onChange={(e) => change({ mode: 'Personalizzato', from: e.target.value })}
            />
          </label>
          <label>
            Al
            <input
              type="date"
              min="1901-01-01"
              max="2199-12-31"
              value={f.to}
              onChange={(e) => change({ mode: 'Personalizzato', to: e.target.value })}
            />
          </label>
          {f.chart !== 'Confronto annuale' &&
            field('Confronto', 'prev', ['Periodo precedente', 'Anno precedente'], false)}
        </div>
        <details>
          <summary>
            Filtri
            {['category', 'merchant', 'instrument', 'tag', 'cost', 'frequency'].some((k) => f[k])
              ? ' attivi'
              : ''}
          </summary>
          {(!instruments.length || !merchantsFilter.length || !tagFilter.length) && (
            <p>I filtri si attivano quando aggiungi conti o registri movimenti con esercente e tag.</p>
          )}
          <div className="cf-filters">
            {field(
              'Categoria',
              'category',
              tags([...data.categories.map((c) => c.name), ...base.map((e) => e.item.category), f.category]),
            )}
            <label>
              Conto o carta
              <select
                disabled={!instruments.length && !f.instrument}
                value={f.instrument ?? ''}
                onChange={(e) => change({ instrument: e.target.value })}
              >
                <option value="">{instruments.length ? 'Tutti' : 'Nessun conto'}</option>
                {f.instrument && !instruments.some((a) => a.id === f.instrument) && (
                  <option value={f.instrument}>Strumento non disponibile</option>
                )}
                {instruments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {field('Esercente', 'merchant', merchantsFilter)}
            {field('Tag', 'tag', tagFilter)}
            {field('Tipo di spesa', 'cost', Object.values(cost))}
            {field('Frequenza', 'frequency', ['Ricorrente', 'Occasionale'])}
          </div>
        </details>
        {!valid && (
          <p role="alert" className="negative">
            Per salvare il report, scegli un periodo valido dal 1901 al 2199 con la data iniziale precedente o
            uguale a quella finale.
          </p>
        )}
        <div className="between">
          <div className="row">
            {data.reports.length > 0 && (
              <select
                aria-label="Report salvati"
                value={saved}
                onChange={(e) => {
                  choose(e.target.value)
                  const report = data.reports.find((r) => r.name === e.target.value)
                  if (report) set(report.filters)
                }}
              >
                <option value="">Report salvati</option>
                {data.reports.map((r) => (
                  <option key={r.name}>{r.name}</option>
                ))}
              </select>
            )}
            {saved && (
              <button
                className="icon"
                aria-label="Elimina report"
                onClick={async () => {
                  if (
                    confirm('Eliminare il report salvato?') &&
                    (await save({ ...data, reports: data.reports.filter((r) => r.name !== saved) }))
                  )
                    choose('')
                }}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
          <button disabled={!valid} onClick={() => ask(true)}>
            <Bookmark size={15} />
            Salva report
          </button>
        </div>
      </section>
      {valid && since && observed.from !== range.from && (
        <p className="muted">
          {beforeStart ? 'Periodo precedente al monitoraggio. ' : ''}Dati disponibili dal {display(since)}.
        </p>
      )}
      {valid && !beforeStart && (
        <>
          <div className="grid4 metric-grid">
            {[
              ['Entrate', money(earned)],
              ['Spese nette', money(spent)],
              ['Risparmio', money(earned - spent)],
              ['Tasso di risparmio', earned > 0 ? percent(1 - spent / earned) : '—'],
            ].map(([label, v]) => (
              <div className="panel cf-metric" key={label}>
                <span className="muted">{label}</span>
                <strong className="amount">{v}</strong>
              </div>
            ))}
          </div>
          <section className="panel stack">
            <div className="between">
              <h2>{merchants ? 'Esercenti' : 'Analisi del periodo'}</h2>
              <div className="row">
                <select
                  aria-label="Grafico"
                  value={f.chart}
                  onChange={(e) => change({ chart: e.target.value })}
                >
                  {charts.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
            </div>
            {all.length ? (
              <div className="amount cf-chart">
                <ReportChart
                  items={all}
                  previous={within(filtered, prev)}
                  range={observed}
                  since={since}
                  chart={f.chart}
                  by={by}
                  open={open}
                />
              </div>
            ) : (
              <p className="muted">Nessun movimento confermato nel periodo con questi filtri.</p>
            )}
            <small className="muted">
              Solo operazioni confermate. I rimborsi riducono la spesa. Giroconti, pagamenti degli estratti
              conto e quote di capitale sono esclusi.
              {f.chart === 'Flussi' &&
                ' Il diagramma separa gli importi in entrata e in uscita, inclusi i rimborsi.'}
              {['Composizione', 'Treemap'].includes(f.chart) && ' Compaiono solo gruppi con spesa positiva.'}
            </small>
            {!!days && (
              <div className="between amount">
                <span>{money(spent / days)} al giorno</span>
                <span>{money((spent * 365.2425) / 12 / days)} al mese su base annua</span>
                <span>
                  Spese fisse ·{' '}
                  {spent > 0
                    ? percent(
                        sum(
                          all.filter((e) => e.item.cost === 'fixed'),
                          spend,
                        ) / spent,
                      )
                    : '—'}
                </span>
              </div>
            )}
          </section>
          <section className="panel stack">
            <div className="between">
              <h2>Dettaglio</h2>
              <div className="row">
                <select
                  aria-label="Raggruppa per"
                  value={f.group}
                  onChange={(e) => change({ group: e.target.value })}
                >
                  {keys.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <select
                  aria-label="Ordina per"
                  value={f.order ?? 'Spesa'}
                  onChange={(e) => change({ order: e.target.value })}
                >
                  <option>Spesa</option>
                  <option>Aumento</option>
                </select>
              </div>
            </div>
            <div className="between">
              <small className="muted">
                Confronto dal {display(prev.from)} al {display(prev.to)}
              </small>
              {comparable ? (
                <span className="amount">Δ spese {money(spent - compared)}</span>
              ) : (
                <span>Storico insufficiente per il confronto.</span>
              )}
            </div>
            <div className="cf-list" tabIndex={0} role="region" aria-label="Confronto per gruppo">
              <table>
                <thead>
                  <tr>
                    <th>{f.group}</th>
                    <th>Spese</th>
                    <th>Entrate</th>
                    <th>Movimenti</th>
                    <th>Spese precedenti</th>
                    <th>Differenza</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ name, lines, amount, previous, delta }) => (
                    <tr key={name}>
                      <td>
                        <button className="cf-link" onClick={() => open(name, lines)}>
                          {name}
                        </button>
                      </td>
                      <td className="amount">{money(amount)}</td>
                      <td className="amount">{money(sum(lines, income))}</td>
                      <td>{new Set(lines.map((e) => e.item.id + ':' + e.date)).size}</td>
                      <td>
                        {comparable ? (
                          <button
                            className="amount cf-link"
                            onClick={() => open(name, oldGroups.get(name) ?? [])}
                          >
                            {money(previous)}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={'amount ' + (delta > 0 ? 'negative' : delta < 0 ? 'positive' : '')}>
                        {comparable ? money(delta) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!!spikes.length && (
              <button className="amount" onClick={() => open('Spese sopra la soglia', spikes)}>
                {spikes.length} spese oltre il triplo della mediana ({money(median)})
              </button>
            )}
          </section>
        </>
      )}
      {naming && (
        <Modal title="Salva report" onClose={() => ask(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (
                !name ||
                (data.reports.some((r) => r.name === name) && !confirm('Sostituire il report esistente?'))
              )
                return
              if (
                await save({
                  ...data,
                  reports: replaceOrAppend(data.reports, { name, filters: f }, (r) => r.name === name),
                })
              ) {
                choose(name)
                ask(false)
              }
            }}
          >
            <label>
              Nome
              <input name="name" required maxLength={60} />
            </label>
            <small className="muted">
              Il report conserva le date, il grafico, i filtri e il raggruppamento scelti.
            </small>
            <DraftActions>
              <button className="primary">Salva</button>
            </DraftActions>
          </form>
        </Modal>
      )}
      {detail && (
        <Modal title={detail.name} onClose={() => show(undefined)}>
          <div className="stack">
            {!detail.lines.length && <p className="muted">Nessun movimento nel periodo.</p>}
            {detail.lines.map(({ item, date, sum }, i) => (
              <div className="between cf-divider" key={i}>
                <div>
                  <b>{item.name}</b>
                  <div className="muted">
                    {display(date)} · {item.category} · {instrument(item.account)}
                  </div>
                </div>
                <b className={'amount ' + (sum < 0 ? 'negative' : 'positive')}>{money(sum)}</b>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}
function spendOrZero(item?: Entry) {
  return item ? spend(item) : 0
}
