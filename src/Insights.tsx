import { useListOrder } from './ListOrderControl'
import { DataTable, Pair, Pairs, useView, ViewToggle, type Column } from './DataTable'
import { accountSubtitle } from './accountOptions'
import { updateById } from './financeOps'
import { cashStart, wealthStart } from './monitoring'
import { book, liquidationEstimate, type Invest, type Position } from './invest'
import { useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, CalendarCheck, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Asset, Data, Entry, Props } from './types'
import { cents, entries, forecast, money, occurrences, today, uid } from './model'
import { DraftActions, HelpTip, Chart, Modal, Month, PrivateInput } from './ui'
import {
  budgetIncome,
  budgetSummary,
  matches,
  monthCount,
  offsetDays,
  offsetMonth,
  periodRange,
  spend,
  splitEntries,
  sum,
  valuation,
  wealthAt,
  within,
} from './analytics'
import { Reports } from './Reports'
import { chartText } from './ReportChart'
import './insights.css'

type Budget = Data['budgets'][number]
type Goal = Data['goals'][number]
const value = (n: number) => (n ? (n / 100).toFixed(2) : '')
const num = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 })
const date = (key: string) => key.split('-').reverse().join('/')
const pct = (n: number) => num(100 * n) + '%'

function Metric({ label, amount, detail }: { label: string; amount: number | string; detail?: ReactNode }) {
  return (
    <section className="panel cf-metric">
      <span className="muted">{label}</span>
      <strong className="amount">{typeof amount === 'number' ? money(amount) : amount}</strong>
      {detail && <small className="muted">{detail}</small>}
    </section>
  )
}

function Edit({ edit, remove }: { edit: () => void; remove: () => void }) {
  return (
    <div className="row">
      <button className="icon" aria-label="Modifica" onClick={edit}>
        <Pencil size={15} />
      </button>
      <button
        className="icon"
        aria-label="Elimina"
        onClick={() => confirm('Eliminare questa voce e il suo storico?') && remove()}
      >
        <Trash2 size={15} />
      </button>
    </div>
  )
}

function Amount({
  label,
  name,
  initial = 0,
  allowZero = false,
}: {
  label: string
  name: string
  initial?: number
  allowZero?: boolean
}) {
  return (
    <label>
      {label} (€)
      <PrivateInput
        required
        type="number"
        step=".01"
        min={allowZero ? 0 : 0.01}
        name={name}
        defaultValue={allowZero && !initial ? 0 : value(initial)}
        placeholder="0,00"
      />
    </label>
  )
}

function Meter({
  used,
  cap,
  planned = 0,
  warn = false,
}: {
  used: number
  cap: number
  planned?: number
  warn?: boolean
}) {
  const width = (n: number) => Math.min(100, Math.max(0, (100 * n) / cap)) + '%'
  return (
    <div className={'cf-meter' + (warn ? ' cf-warn' : '')}>
      <i style={{ width: width(used) }} />
      <i style={{ width: width(planned) }} />
    </div>
  )
}

function BudgetPage({ data, save, month, setMonth }: Props) {
  const [annual, toggle] = useState(false)
  const [draft, set] = useState<Budget>()
  const [error, message] = useState('')
  const [detail, details] = useState<Budget>()
  const period = annual ? month.slice(0, 4) : month
  const previous = annual ? String(+period - 1) : offsetMonth(period, -1)
  const now = today()
  const items = data.budgets
    .filter((b) => b.month === period)
    .sort((a, b) => a.category.localeCompare(b.category))
  const prior = data.budgets.filter(
    (b) => b.month === previous && !items.some((x) => x.category === b.category),
  )
  const first = [annual ? previous : offsetMonth(month, -3), ...data.budgets.map((b) => b.month)].sort()[0]
  const all = useMemo(
    () => splitEntries(entries(data, periodRange(first).from, periodRange(period).to)),
    [first, data, period],
  )
  const categories = [
    ...new Set(
      [
        ...data.categories.map((c) => c.name),
        ...all.map((e) => e.item.category),
        draft?.category ?? '',
      ].filter(Boolean),
    ),
  ].sort()
  const funding = useMemo(() => budgetIncome(all, period, now), [all, period, now])
  const summaries = items.map((b) => ({ ...b, ...budgetSummary(b, data.budgets, all, now) }))
  // Parent category envelopes include their children.
  const top = summaries.filter((b) => !items.some((p) => p.id !== b.id && matches(b.category, p.category)))
  const total = sum(top, (b) => b.cap),
    spent = sum(top, (b) => b.spent),
    reserved = sum(top, (b) => b.reserved)
  const days = top[0]?.daysLeft ?? 0
  const update = (b?: Budget) => {
    message('')
    set(b)
  }
  function suggest(category: string) {
    const from = annual ? previous + '-01-01' : offsetMonth(month, -3) + '-01'
    if ((cashStart(data) ?? now) > from) return 0
    const range = { from, to: periodRange(previous).to }
    const history = within(all, range).filter(
      (e) => e.date <= now && e.item.status !== 'planned' && matches(e.item.category, category),
    )
    return Math.max(0, Math.round(sum(history, spend) / (annual ? 1 : 3)))
  }
  const lines = detail
    ? within(all, periodRange(period))
        .filter((e) => matches(e.item.category, detail.category) && spend(e) !== 0)
        .sort((a, b) => a.date.localeCompare(b.date))
    : []
  return (
    <div className="stack">
      <div className="between">
        <div className="row">
          <select
            aria-label="Periodo di budget"
            value={annual ? 'year' : 'month'}
            onChange={(e) => toggle(e.target.value === 'year')}
          >
            <option value="month">Mensile</option>
            <option value="year">Annuale</option>
          </select>
          {annual && (+period <= 1901 || +period >= 2199) && (
            <small>Puoi consultare gli anni dal 1901 al 2199.</small>
          )}
          {annual ? (
            <div className="row">
              <button
                aria-label="Anno precedente"
                disabled={+period <= 1901}
                onClick={() => setMonth(offsetMonth(month, -12))}
              >
                <ChevronLeft size={16} />
              </button>
              <strong>{period}</strong>
              <button
                aria-label="Anno successivo"
                disabled={+period >= 2199}
                onClick={() => setMonth(offsetMonth(month, 12))}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          ) : (
            <Month month={month} setMonth={setMonth} />
          )}
        </div>
        <div className="row">
          {!!prior.length && (
            <button
              onClick={() =>
                save({
                  ...data,
                  budgets: [...data.budgets, ...prior.map((b) => ({ ...b, id: uid(), month: period }))],
                })
              }
            >
              Copia da {previous}
            </button>
          )}
          <button
            className="primary"
            onClick={() => update({ id: uid(), category: '', month: period, value: 0, threshold: 80 })}
          >
            <Plus size={16} /> Nuovo budget
          </button>
        </div>
      </div>
      {!!funding.lines.length && (
        <section className="panel stack">
          <div className="between">
            <h2>Entrate per il budget</h2>
            <strong className="amount">{money(funding.total)}</strong>
          </div>
          <div className="between">
            <span>
              Confermate <b className="amount">{money(funding.confirmed)}</b>
            </span>
            <span>
              Attese <b className="amount">{money(funding.expected)}</b>
            </span>
          </div>
          {!!top.length && (
            <div className="between">
              <span>
                Entrate meno limiti di spesa
                <HelpTip label="Entrate e limiti">
                  Entrate confermate e attese meno i limiti impostati per il periodo, esclusi i residui
                  riportati. Un valore negativo indica che i limiti superano le entrate del periodo. I limiti
                  restano quelli che hai scelto.
                </HelpTip>
              </span>
              <b className="amount">{money(funding.total - sum(top, (b) => b.value))}</b>
            </div>
          )}
          <details>
            <summary>Dettaglio delle entrate e mese di budget</summary>
            {funding.lines.map(({ entry: e, month, included, confirmed }, i) => (
              <div className={included ? 'cf-income' : 'cf-income muted'} key={i}>
                <div>
                  <strong>{e.item.name}</strong>
                  <small className="muted cf-income-date">
                    {date(e.date)} · {confirmed ? 'Confermata' : 'Attesa'} · Budget {month.slice(5)}/
                    {month.slice(0, 4)}
                    {!included && ' · Esclusa dal totale'}
                  </small>
                </div>
                <span className="amount">{money(e.sum)}</span>
              </div>
            ))}
          </details>
        </section>
      )}
      {!!items.length ? (
        <>
          <div className="grid4 metric-grid">
            <Metric label="Budget disponibile" amount={total} />
            <Metric label="Speso" amount={spent} />
            <Metric label="Impegni" amount={reserved} />
            <Metric
              label="Residuo"
              amount={total - spent - reserved}
              detail={
                days > 0 ? (
                  <span className="amount">
                    {money(Math.max(0, Math.floor((total - spent - reserved) / days)))} al giorno
                  </span>
                ) : (
                  'Periodo concluso'
                )
              }
            />
          </div>
          <section className="panel stack">
            <div className="between">
              <h2>Limiti di spesa</h2>
              <small className="muted">La fascia tratteggiata indica gli impegni.</small>
            </div>
            {summaries.map((b) => (
              <div key={b.id} className="cf-divider stack">
                <div className="between">
                  <div className="row">
                    <button className="cf-link" onClick={() => details(b)}>
                      {b.category || 'Totale generale'}
                    </button>
                    {b.spent + b.reserved >= (b.cap * (b.threshold ?? 80)) / 100 && (
                      <span className={b.remaining < 0 ? 'badge negative' : 'badge cf-threshold'}>
                        {b.remaining < 0 ? 'Limite superato' : 'Soglia raggiunta'}
                      </span>
                    )}
                  </div>
                  <div className="row">
                    <b className="amount">
                      {money(b.spent)} / {money(b.cap)}
                    </b>
                    <Edit
                      edit={() => update(b)}
                      remove={() => save({ ...data, budgets: data.budgets.filter((x) => x.id !== b.id) })}
                    />
                  </div>
                </div>
                <Meter used={b.spent} cap={b.cap} planned={b.reserved} warn={b.remaining < 0} />
                <div className="between amount">
                  <small className="muted">
                    Impegni {money(b.reserved)} · Stima finale {money(b.projected)}
                    {b.carried > 0 ? ' · Riporto ' + money(b.carried) : ''}
                  </small>
                  <strong className={b.remaining < 0 ? 'negative' : 'positive'}>
                    Residuo {money(b.remaining)}
                  </strong>
                </div>
              </div>
            ))}
            <small className="muted">
              Ogni limite comprende le sottocategorie. I totali le contano una volta sola. La stima proietta
              il ritmo delle spese occasionali e aggiunge gli impegni registrati.
            </small>
          </section>
        </>
      ) : (
        <section className="panel">
          <h2>Quanto vuoi spendere?</h2>
          <p className="muted">
            Imposta un limite complessivo o scegli una categoria. Le spese con carta contano il giorno
            dell’acquisto.
          </p>
        </section>
      )}
      {detail && (
        <Modal title={detail.category || 'Totale generale'} onClose={() => details(undefined)}>
          <div className="stack">
            {!lines.length && <p className="muted">Nessuna spesa nel periodo.</p>}
            {lines.map(({ item, date: key, sum }, i) => (
              <div key={i} className="between cf-divider">
                <div>
                  <b>{item.name}</b>
                  <div className="muted">
                    {date(key)} · {item.category}
                  </div>
                </div>
                <div className="row">
                  {(key > now || item.status === 'planned') && <span className="badge">Previsto</span>}
                  <b className="amount">{money(sum)}</b>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {draft && (
        <Modal title={'Budget · ' + period} onClose={() => update()}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              if (items.some((b) => b.id !== draft.id && b.category === draft.category))
                return message('Esiste già un budget per questa categoria.')
              if (await save({ ...data, budgets: updateById(data.budgets, draft) })) update()
            }}
          >
            {!categories.length && (
              <small>
                Puoi impostare il totale generale. Per un budget specifico aggiungi una categoria in Categorie
                e regole.
              </small>
            )}
            <label>
              Categoria
              <select
                disabled={!categories.length}
                value={draft.category}
                onChange={(e) => set({ ...draft, category: e.target.value })}
              >
                <option value="">Totale generale</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Limite (€)
              <PrivateInput
                required
                type="number"
                step=".01"
                min=".01"
                value={draft.value ? draft.value / 100 : ''}
                onChange={(e) => set({ ...draft, value: cents(e.target.value || '0') })}
              />
            </label>
            {suggest(draft.category) > 0 && (
              <button
                className="amount"
                type="button"
                onClick={() => set({ ...draft, value: suggest(draft.category) })}
              >
                Usa {annual ? 'la spesa dello scorso anno' : 'la media dei tre mesi precedenti'} ·{' '}
                {money(suggest(draft.category))}
              </button>
            )}
            <label>
              Soglia di avviso (%)
              <PrivateInput
                type="number"
                min="1"
                max="100"
                required
                value={draft.threshold ?? 80}
                onChange={(e) => set({ ...draft, threshold: +e.target.value })}
              />
            </label>
            <label className="row" style={{ flexDirection: 'row' }}>
              <input
                type="checkbox"
                checked={!!draft.rollover}
                onChange={(e) => set({ ...draft, rollover: e.target.checked })}
              />
              Aggiungi il residuo positivo del periodo precedente
            </label>
            <DraftActions error={error}>
              <button className="primary">Salva budget</button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Goals({ data, save, go }: Props) {
  const [draft, set] = useState<Goal>()
  const now = today()
  return (
    <div className="stack">
      <div className="between">
        <div>
          <p className="muted">Registra le somme già accantonate. I saldi dei conti rimangono invariati.</p>
          <button className="ghost" onClick={() => go('funds')}>
            Collega un obiettivo ai fondi virtuali
          </button>
        </div>
        <button
          className="primary"
          onClick={() => set({ id: uid(), name: '', target: 0, saved: 0, date: offsetDays(now, 365) })}
        >
          <Plus size={16} />
          Nuovo obiettivo
        </button>
      </div>
      <div className="grid2">
        {data.goals.map((g) => {
          const remaining = g.target - g.saved
          const months = Math.max(1, monthCount(now, g.date))
          return (
            <section className="panel stack" key={g.id}>
              <div className="between">
                <h2>{g.name}</h2>
                <Edit
                  edit={() => set(g)}
                  remove={() => save({ ...data, goals: data.goals.filter((x) => x.id !== g.id) })}
                />
              </div>
              <div className="between amount">
                <strong>
                  {money(g.saved)} / {money(g.target)}
                </strong>
                <span>{pct(g.saved / g.target)}</span>
              </div>
              <Meter used={g.saved} cap={g.target} />
              <div className="between">
                <small className="muted">{date(g.date)}</small>
                <strong className="amount">
                  {remaining <= 0
                    ? 'Raggiunto'
                    : now > g.date
                      ? 'Scaduto · mancano ' + money(remaining)
                      : money(Math.ceil(remaining / months)) + ' al mese'}
                </strong>
              </div>
            </section>
          )
        })}
      </div>
      {draft && (
        <Modal title="Obiettivo di risparmio" onClose={() => set(undefined)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              const goal = {
                ...draft,
                name: String(f.get('name')).trim(),
                date: String(f.get('date')),
                target: cents(String(f.get('target'))),
                saved: cents(String(f.get('saved'))),
              }
              if (await save({ ...data, goals: updateById(data.goals, goal) })) set(undefined)
            }}
          >
            <label>
              Nome
              <input name="name" defaultValue={draft.name} required maxLength={60} />
            </label>
            <Amount label="Obiettivo" name="target" initial={draft.target} />
            <Amount label="Accantonato" name="saved" initial={draft.saved} allowZero />
            <label>
              Scadenza
              <input name="date" type="date" defaultValue={draft.date} required />
            </label>
            <DraftActions>
              <button className="primary">Salva obiettivo</button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </div>
  )
}

const assets = ['Investimenti', 'Immobile', 'Veicolo', 'Credito', 'Bene materiale', 'Altra attività']
const debts = ['Mutuo', 'Prestito', 'Finanziamento', 'Altro debito']

function Liquidation({
  invest,
  positions,
  at,
  net,
  go,
}: {
  invest: Invest
  positions: Position[]
  at: string
  net: number
  go: Props['go']
}) {
  const { lines, gains, tax, missing, afterTax } = liquidationEstimate(positions, invest.instruments, net)
  const portfolios = new Map(invest.portfolios.map((p) => [p.id, p.name]))
  const staleBefore = offsetDays(at, -5)
  const stale = lines.some(({ position }) => position.quoteDate && position.quoteDate < staleBefore)
  return (
    <section className="panel cf-liquidation" aria-label="Simulazione di vendita">
      <div className="between">
        <div className="row cf-liquidation-title">
          <h2>Patrimonio dopo la vendita dei titoli</h2>
          <HelpTip label="Patrimonio dopo la vendita">
            Dal patrimonio netto sottraiamo le imposte stimate sui guadagni delle posizioni aperte. Usiamo il
            costo medio registrato, che può differire da quello fiscale. La simulazione esclude commissioni di
            vendita e compensazioni con perdite. Non genera movimenti.
          </HelpTip>
        </div>
        {afterTax === undefined ? (
          <b>Stima incompleta</b>
        ) : (
          <div className="row">
            <span className="badge">Stima</span>
            <strong className="amount">{money(afterTax)}</strong>
          </div>
        )}
      </div>
      {missing > 0 && (
        <div className="between">
          <span>
            {missing === lines.length ? 'Nessuna quotazione disponibile' : 'Quotazioni incomplete'} al{' '}
            {date(at)}.{missing < lines.length && ' Importi parziali per i soli titoli quotati.'}
          </span>
          <button className="cf-link" onClick={() => go('quotes')}>
            Apri Quotazioni
          </button>
        </div>
      )}
      {missing < lines.length && (
        <div className="row cf-liquidation-totals">
          <div className="between">
            <span className="muted">Plusvalenze latenti</span>
            <b className="amount">{money(gains)}</b>
          </div>
          <div className="between">
            <span className="muted">Imposte stimate</span>
            <b className="amount">{money(tax ? -tax : 0)}</b>
          </div>
        </div>
      )}
      {stale && <small>Alcune quotazioni risalgono a più di 5 giorni prima della data selezionata.</small>}
      <details>
        <summary>Calcolo per posizione al {date(at)}</summary>
        <div className="stack">
          {lines.map(({ position: p, instrument, rate, gain, tax }) => (
            <div className="between cf-divider" key={p.portfolio + ':' + p.instrument}>
              <div>
                <b>
                  {instrument.ticker} · {instrument.market} · {portfolios.get(p.portfolio)}
                </b>
                <div className="muted">
                  {p.quoteDate ? (
                    <>
                      Prezzo del {date(p.quoteDate)}
                      {p.quoteDate < staleBefore && ' · Da verificare'}
                      <div>
                        Valore <span className="amount">{money(p.value)}</span> · Costo{' '}
                        <span className="amount">{money(p.cost)}</span>
                      </div>
                    </>
                  ) : (
                    'Quotazione mancante'
                  )}
                </div>
              </div>
              <div>
                {gain === undefined ? (
                  'Imposta non stimabile'
                ) : (
                  <>
                    <span className="amount">{money(gain)}</span> × {rate.toLocaleString('it-IT')}% ={' '}
                    <b className="amount">{money(tax)}</b>
                  </>
                )}
              </div>
            </div>
          ))}
          <div className="between">
            <small>Si applicano le aliquote attuali ai soli guadagni, anche nelle simulazioni passate.</small>
            <button onClick={() => go('instruments')}>Modifica aliquote in Strumenti</button>
          </div>
        </div>
      </details>
    </section>
  )
}

function Wealth({ data, save, page, baselineDate, go }: Props) {
  const [view, setView] = useView('assets')
  const order = useListOrder()
  const [draft, set] = useState<Asset>()
  const [duration, span] = useState(12)
  const { legend, yAxis, axisLabel } = chartText()
  const [at, select] = useState(baselineDate ?? today())
  const [error, warn] = useState('')
  const dateKey = at && at <= today() && at >= '1901-01-01' ? at : today()
  const capital = useMemo(
    () => entries(data, '1900-01-01', dateKey).filter((e) => e.item.splits?.some((p) => p.asset)),
    [data, dateKey],
  )
  const since = wealthStart(data)
  const series = useMemo(
    () =>
      Array.from({ length: duration }, (_, i) => offsetMonth(dateKey, i - duration + 1))
        .filter((month) => month === dateKey.slice(0, 7) || (since && month >= since.slice(0, 7)))
        .map((month) => {
          const rows = forecast(data, month, '', true).rows
          const row = month === dateKey.slice(0, 7) ? rows[+dateKey.slice(-2) - 1] : rows.at(-1)!
          return { row, ...wealthAt(data.assets, row, capital, data.invest) }
        }),
    [duration, dateKey, data, capital, since],
  )
  const latest = series.at(-1)!
  const positions = data.invest ? book(data.invest, dateKey).filter((p) => p.quantity > 0) : []
  const delta = series.length > 1 ? latest.net - series.at(-2)!.net : undefined
  const yearAgo = useMemo(() => {
    const month = offsetMonth(dateKey, -12)
    const rows = forecast(data, month, '', true).rows
    const row = rows[Math.min(+dateKey.slice(-2), rows.length) - 1]
    return since && row.date >= since ? wealthAt(data.assets, row, capital, data.invest) : undefined
  }, [data, capital, dateKey, since])
  const averageFrom = offsetMonth(dateKey, -3) + '-01'
  const spending =
    (cashStart(data) ?? dateKey) > averageFrom
      ? 0
      : sum(
          splitEntries(entries(data, averageFrom, offsetDays(dateKey.slice(0, 7) + '-01', -1))).filter(
            (e) => e.item.status !== 'planned',
          ),
          spend,
        ) / 3
  const edit = (a?: Asset) => {
    warn('')
    set(a)
  }
  const create = (debt: boolean) =>
    edit({
      id: uid(),
      name: '',
      kind: debt ? 'Mutuo' : 'Investimento',
      debt,
      history: [{ date: dateKey, value: 0 }],
    })
  const removeAsset = (a: Asset) => save({ ...data, assets: data.assets.filter((x) => x.id !== a.id) })
  const current = new Map(data.assets.map((a) => [a.id, valuation(a, dateKey, capital)]))
  const assetColumns: Column<Asset>[] = [
    { key: 'kind', label: 'Tipo', level: 2, underName: true, value: (a) => a.kind, cell: (a) => a.kind },
    {
      key: 'date',
      label: 'Ultima valutazione',
      level: 1,
      num: true,
      value: (a) => current.get(a.id)?.date,
      cell: (a) => {
        const last = current.get(a.id)
        return last ? date(last.date) : '—'
      },
    },
    {
      key: 'value',
      label: 'Valore',
      level: 0,
      num: true,
      value: (a) => current.get(a.id)?.value,
      cell: (a) => {
        const last = current.get(a.id)
        return last ? <span className="amount">{money(last.value)}</span> : '—'
      },
    },
  ]
  const assetGroups = [false, true]
    .map((debt) => ({ debt, rows: data.assets.filter((a) => a.debt === debt) }))
    .filter((g) => g.rows.length)
    .map(({ debt, rows }) => ({
      key: String(debt),
      rows,
      title: (
        <div className="between">
          {debt ? 'Altre passività' : 'Altre attività'}
          <strong className="amount">{money(sum(rows, (a) => current.get(a.id)?.value ?? 0))}</strong>
        </div>
      ),
    }))
  const history = (i: number, patch: Partial<Asset['history'][number]>) => {
    if (draft) set({ ...draft, history: draft.history.map((v, j) => (i === j ? { ...v, ...patch } : v)) })
  }
  return (
    <div className="stack">
      <div className="between">
        <label className="row cf-date">
          Situazione al
          <input
            type="date"
            min="1901-01-01"
            max={today()}
            value={at}
            onChange={(e) => select(e.target.value)}
          />
        </label>
        <div className="row">
          <button onClick={() => create(true)}>
            <Plus size={16} />
            Passività
          </button>
          <button className="primary" onClick={() => create(false)}>
            <Plus size={16} />
            Attività
          </button>
        </div>
      </div>
      {since && dateKey < since ? (
        <p className="panel">Nessuna rilevazione alla data selezionata. Monitoraggio dal {date(since)}.</p>
      ) : (
        <>
          <div className="grid4 metric-grid">
            <Metric
              label="Patrimonio netto"
              amount={latest.net}
              detail={
                delta === undefined ? (
                  'Confronto mensile non disponibile'
                ) : (
                  <span className="amount">
                    {delta >= 0 ? '+' : ''}
                    {money(delta)} da fine mese scorso
                  </span>
                )
              }
            />
            <Metric label="Totale attività" amount={latest.gross} />
            <Metric
              label="Totale passività"
              amount={latest.debts}
              detail={
                latest.gross ? (
                  <span className="amount">{pct(latest.debts / latest.gross)} delle attività</span>
                ) : null
              }
            />
            <Metric
              label="Finanziario netto"
              amount={latest.financial}
              detail="Esclusi immobili, veicoli e beni materiali"
            />
          </div>
          {page === 'wealth' && data.invest && positions.length > 0 && (
            <Liquidation invest={data.invest} positions={positions} at={dateKey} net={latest.net} go={go} />
          )}
          {page === 'wealth' && (
            <section className="panel stack">
              <div className="between">
                <h2>Evoluzione patrimoniale</h2>
                <select
                  aria-label="Durata dello storico"
                  value={duration}
                  onChange={(e) => span(+e.target.value)}
                >
                  {[6, 12, 24, 36, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} mesi
                    </option>
                  ))}
                </select>
              </div>
              {series.length < 2 ? (
                <p>
                  {since && since <= dateKey
                    ? 'Prima rilevazione del patrimonio. Il grafico sarà disponibile dal mese successivo.'
                    : 'Nessuna rilevazione alla data selezionata.'}
                </p>
              ) : (
                <div className="amount">
                  <Chart
                    height={280}
                    option={{
                      tooltip: {
                        trigger: 'axis',
                        renderMode: 'richText',
                        valueFormatter: (n: number) => money(100 * n),
                      },
                      legend,
                      color: ['#089780', '#6980d7', '#d67368'],
                      xAxis: {
                        type: 'category',
                        axisLabel,
                        data: series.map((s) => date(s.row.date).slice(3)),
                      },
                      yAxis,
                      grid: { left: 10, right: 10, bottom: 40, top: 15, containLabel: true },
                      series: [
                        {
                          name: 'Netto',
                          type: 'line',
                          areaStyle: { opacity: 0.1 },
                          data: series.map((s) => s.net / 100),
                        },
                        { name: 'Attività', type: 'line', data: series.map((s) => s.gross / 100) },
                        { name: 'Passività', type: 'line', data: series.map((s) => s.debts / 100) },
                      ],
                    }}
                  />
                </div>
              )}
              <div className="between">
                <strong>Variazione in 12 mesi</strong>
                <strong className="amount">
                  {yearAgo ? money(latest.net - yearAgo.net) : 'Storico insufficiente'}
                </strong>
              </div>
              <small className="muted">
                Saldi a fine mese e ultima valutazione disponibile per ogni voce. I movimenti previsti sono
                esclusi.
              </small>
            </section>
          )}
          <section className="panel stack">
            <div className="between">
              <h2>Conti e carte</h2>
              <strong className="amount">
                {money(
                  latest.row.total -
                    latest.row.cardDebt -
                    (latest.row.pendingCost ?? 0) +
                    (latest.row.transit ?? 0) +
                    (latest.row.receivable ?? 0),
                )}
              </strong>
            </div>
            {order('accounts', data.accounts)
              .filter((a) => a.start <= dateKey)
              .map((a) => {
                const locked = latest.row.locked?.[a.id] ?? 0
                return (
                  <div key={a.id}>
                    <div className="between">
                      <div>
                        {a.name}
                        <small className="account-subtitle">{accountSubtitle(a)}</small>
                      </div>
                      <b className="amount">{money(latest.row.balances[a.id])}</b>
                    </div>
                    {locked > 0 && (
                      <div className="account-breakdown">
                        <div className="between">
                          <span>
                            Di cui vincolati{' '}
                            <HelpTip label={'Saldo di ' + a.name}>
                              Il saldo comprende già il capitale vincolato. Con 1.000 € vincolati e 50 €
                              liberi, il conto vale 1.050 € nel patrimonio.
                            </HelpTip>
                          </span>
                          <span className="amount">{money(locked)}</span>
                        </div>
                        {!!latest.row.pending?.[a.id]?.outgoing && (
                          <div className="between">
                            In attesa di addebito{' '}
                            <span className="amount">{money(latest.row.pending[a.id].outgoing)}</span>
                          </div>
                        )}
                        <div className="between">
                          Liberi <span className="amount">{money(latest.row.free![a.id])}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            <div className="between">
              <span>Saldo carte da regolare</span>
              <b className="amount">{money(-latest.row.cardDebt)}</b>
            </div>
            {!!latest.row.pendingCost && (
              <div className="between">
                Uscite da contabilizzare <b className="amount">{money(-latest.row.pendingCost)}</b>
              </div>
            )}
            {!!latest.row.transit && (
              <div className="between">
                In transito <b className="amount">{money(latest.row.transit)}</b>
              </div>
            )}
            {!!latest.row.receivable && (
              <div className="between">
                Regolamenti da incassare <b className="amount">{money(latest.row.receivable)}</b>
              </div>
            )}
            <small className="muted amount">
              Autonomia sulla liquidità libera al netto delle carte ·{' '}
              {spending > 0
                ? num(
                    Math.max(0, (latest.row.available ?? latest.row.total) - latest.row.cardDebt) / spending,
                  ) + ' mesi'
                : 'dati insufficienti'}{' '}
              (spesa media dei tre mesi precedenti)
            </small>
          </section>
          {data.invest && data.invest.portfolios.length > 0 && (
            <section className="panel stack">
              <div className="between">
                <h2>Titoli inclusi nelle attività</h2>
                <strong className="amount">{money(sum(positions, (p) => p.value))}</strong>
              </div>
              {order('portfolios', data.invest.portfolios).map((portfolio) => {
                const holdings = positions.filter((p) => p.portfolio === portfolio.id)
                if (!holdings.length) return null
                const missing = holdings.filter((p) => !p.quoteDate)
                return (
                  <div key={portfolio.id} className="between">
                    <div>
                      <b>{portfolio.name}</b>
                      <div className="muted">
                        {missing.length === holdings.length
                          ? 'Al costo · Nessuna quotazione disponibile'
                          : missing.length
                            ? 'Al costo per i titoli senza quotazione'
                            : 'Ultime quotazioni disponibili'}
                      </div>
                    </div>
                    <span className="amount">{money(sum(holdings, (p) => p.value))}</span>
                  </div>
                )
              })}
              {!positions.length && <small>Nessun titolo in portafoglio alla data selezionata.</small>}
              <div className="row">
                <small>La liquidità del broker è già in «Conti e carte».</small>
                <HelpTip label="Titoli e liquidità">
                  Se il portafoglio vale 1.050 € di cui 50 € in contanti, qui trovi 1.000 € in titoli. In
                  assenza di quotazioni Cashflow usa il costo di acquisto.
                </HelpTip>
              </div>
            </section>
          )}
        </>
      )}
      {!!data.assets.length && (
        <div className="between">
          <h2>Beni e debiti</h2>
          <ViewToggle view={view} change={setView} />
        </div>
      )}
      {view === 'table' && !!data.assets.length ? (
        <section className="panel table-panel">
          <DataTable
            label="Beni e debiti"
            name="Nome"
            columns={assetColumns}
            rows={data.assets}
            groups={assetGroups}
            footer=""
            details={(a) => (
              <>
                <Pairs>
                  <Pair label="Valutazioni registrate">{a.history.length}</Pair>
                </Pairs>
                <Edit edit={() => edit(a)} remove={() => removeAsset(a)} />
              </>
            )}
          />
        </section>
      ) : (
        <div className="grid2">
          {[false, true].map((debt) => (
            <section className="panel stack" key={String(debt)}>
              <div className="between">
                <h2>{debt ? 'Altre passività' : 'Altre attività'}</h2>
                <button
                  className="icon"
                  aria-label={debt ? 'Aggiungi passività' : 'Aggiungi attività'}
                  onClick={() => create(debt)}
                >
                  <Plus size={17} />
                </button>
              </div>
              {data.assets
                .filter((a) => a.debt === debt)
                .map((a) => {
                  const current = valuation(a, dateKey, capital)
                  return (
                    <div key={a.id} className="between cf-divider">
                      <div>
                        <strong>{a.name}</strong>
                        <div className="muted">
                          {a.kind}
                          {current ? ' · ' + date(current.date) : ''}
                        </div>
                      </div>
                      <div className="row">
                        <b className="amount">{current ? money(current.value) : '—'}</b>
                        <Edit edit={() => edit(a)} remove={() => removeAsset(a)} />
                      </div>
                    </div>
                  )
                })}
              <small className="muted">
                {debt
                  ? 'Aggiorna il debito residuo alla data di ogni valutazione.'
                  : 'Registra il valore di immobili, investimenti e altri beni nel tempo.'}
              </small>
            </section>
          ))}
        </div>
      )}
      {draft && (
        <Modal title={draft.debt ? 'Passività' : 'Attività'} onClose={() => edit()}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              if (new Set(draft.history.map((h) => h.date)).size !== draft.history.length)
                return warn('Inserisci una sola valutazione per data.')
              const next = {
                ...draft,
                history: [...draft.history].sort((a, b) => a.date.localeCompare(b.date)),
              }
              if (await save({ ...data, assets: updateById(data.assets, next) })) edit()
            }}
          >
            <label>
              Nome
              <input
                required
                value={draft.name}
                maxLength={60}
                onChange={(e) => set({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Tipo
              <select value={draft.kind} onChange={(e) => set({ ...draft, kind: e.target.value })}>
                {[...new Set([...(draft.debt ? debts : assets), draft.kind])].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <h3>Valutazioni</h3>
            <small className="muted">
              Il valore di fine giornata include già le operazioni del giorno. Le quote collegate nei giorni
              successivi aggiornano il saldo in automatico.
            </small>
            {draft.history.length === 1 && (
              <small>Serve almeno una valutazione. Aggiungine un’altra prima di rimuovere questa.</small>
            )}
            {draft.history.map((h, i) => (
              <div className="cf-history" key={i}>
                <label>
                  Data
                  <input
                    type="date"
                    required
                    min="1900-01-01"
                    max={today()}
                    value={h.date}
                    onChange={(e) => history(i, { date: e.target.value })}
                  />
                </label>
                <label>
                  Valore (€)
                  <PrivateInput
                    type="number"
                    step=".01"
                    min="0"
                    required
                    value={Number.isFinite(h.value) ? h.value / 100 : ''}
                    onChange={(e) => history(i, { value: cents(e.target.value) })}
                  />
                </label>
                <button
                  type="button"
                  className="icon"
                  aria-label="Rimuovi valutazione"
                  disabled={draft.history.length < 2}
                  onClick={() => set({ ...draft, history: draft.history.filter((_, j) => j !== i) })}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => set({ ...draft, history: [...draft.history, { date: dateKey, value: 0 }] })}
            >
              <Plus size={16} />
              Valutazione
            </button>
            <DraftActions error={error}>
              <button className="primary">Salva</button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Subscriptions({ data }: Props) {
  const now = today()
  const end = offsetDays(offsetMonth(now, 12) + (now.endsWith('-02-29') ? '-28' : now.slice(7)), -1)
  const subs = data.moves
    .filter((m) => m.frequency && m.value < 0 && !m.to && m.kind !== 'adjustment')
    .flatMap((m) => {
      const dates = occurrences(m, now, end)
      if (!dates.length) return []
      const account = [...data.accounts, ...data.cards].find((a) => a.id === m.account)
      return [{ m, next: dates[0], instrument: account?.name, annual: -m.value * dates.length }]
    })
    .sort((a, b) => a.next.localeCompare(b.next))
  const total = sum(subs, (s) => s.annual)
  return (
    <div className="stack">
      <div className="grid3 metric-grid">
        <Metric label="Spese ricorrenti" amount={String(subs.length)} />
        <Metric label="Media mensile" amount={Math.round(total / 12)} />
        <Metric label="Prossimi 12 mesi" amount={total} />
      </div>
      <section className="panel stack">
        <h2>Prossimi rinnovi</h2>
        <small className="muted">
          Tutte le uscite ricorrenti dal {date(now)} al {date(end)}, incluse quelle stimate. Modifica o
          sospendi le singole voci in Ricorrenze.
        </small>
        {subs.map(({ m, next, instrument, annual }) => (
          <div className="between cf-divider" key={m.id}>
            <div>
              <b>{m.name}</b>
              <div className="muted">
                {m.category} · {instrument}
              </div>
            </div>
            <div className="row">
              <CalendarCheck size={16} />
              {date(next)}
            </div>
            <div className="amount">
              <b>{money(-m.value)}</b>
              <div className="muted">{money(annual)} in 12 mesi</div>
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}

export function Insights(props: Props) {
  return (
    <div className="cf-insights">
      {props.page === 'budget' ? (
        <BudgetPage {...props} />
      ) : props.page === 'goals' ? (
        <Goals {...props} />
      ) : props.page === 'subscriptions' ? (
        <Subscriptions {...props} />
      ) : ['wealth', 'assets'].includes(props.page) ? (
        <Wealth {...props} />
      ) : (
        <Reports key={props.page} {...props} />
      )}
    </div>
  )
}
