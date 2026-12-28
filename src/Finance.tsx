import { useListOrder } from './ListOrderControl'
import { useState, type FormEvent, type ComponentProps } from 'react'
import { bookingDate, stateAt, changeState } from './posting'
import {
  Bookmark,
  ChevronDown,
  Copy,
  Eye,
  FileUp,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import type { Data, Move, Props } from './types'
import { Settlement } from './Returns'
import { StampDetails } from './StampDetails'
import { plannedYield } from './yields'
import type { YieldEvent } from './yieldTypes'
import { unsettledYields, cardDuties, allMoves, cents, money, occurrences, onDay, today } from './model'
import { DraftActions, AccountNotice, Modal, Month } from './ui'
import { MoveForm, CashInput, kindNames, pretty, rhythm, statusNames } from './MoveForm'
import { asSingle, before, categoryNames, renameCategory, replaceOccurrence, replaceOrAppend } from './financeOps'
import { listedTotals } from './analytics'
import { earliest } from './monitoring'
import { Wallets } from './Wallets'
import './finance.css'
export { MoveForm }

export function Finance(props: Props) {
  switch (props.page) {
    case 'accounts':
    case 'cards':
      return <Wallets key={props.page} {...props} />
    case 'categories':
      return <Categories {...props} />
    default:
      return <Ledger key={props.page} {...props} />
  }
}

const blank = {
  q: '',
  category: '',
  kind: '',
  status: '',
  source: '',
  min: '',
  max: '',
  from: '',
  to: '',
  repeat: '',
  basis: '',
  hideEstimates: false,
  // Relative periods stay valid in a saved filter. Explicit dates replace them.
  period: '' as '' | 'year' | 'all',
}
const periodNames = { '': 'Mese', year: 'Da inizio anno', all: 'Tutto lo storico' }
type Saved = NonNullable<Data['ledgerFilters']>[number]
function savedFilter({ name, filters: f }: Saved, sources: { id: string }[]) {
  const next: Record<string, string | boolean> = { ...blank }
  for (const key of Object.keys(blank)) if (typeof f[key] === 'string') next[key] = f[key]
  next.hideEstimates = f.hideEstimates === 'true'
  const missing = !!f.source && !sources.some((s) => s.id === f.source)
  if (missing) next.source = ''
  return {
    values: next as typeof blank,
    notice: missing ? 'Il conto o la carta di «' + name + '» non esiste più. Mostro tutti gli strumenti.' : '',
  }
}
type Edit = Pick<ComponentProps<typeof MoveForm>, 'date' | 'move' | 'duplicate' | 'series' | 'recurring'>
function Ledger(props: Props) {
  const { data, save, month, setMonth } = props
  const recurring = props.page === 'recurring'
  const [filter, setFilter] = useState({
    ...blank,
    basis: props.statement ? 'booking' : '',
    q: props.pendingOnly ? '' : (props.focusAccount ?? ''),
    status: props.pendingOnly ? 'pending' : '',
    from: props.pendingOnly ? '1900-01-01' : '',
    source: props.statement?.account ?? '',
    to: props.statement?.date ?? '',
  })
  const [edit, setEdit] = useState<Edit>()
  const [detail, showDetail] = useState<YieldEvent>()
  const [checked, select] = useState<string[]>([])
  const [more, setMore] = useState(false)
  const [editingSelection, editSelection] = useState(false)
  const [busy, setBusy] = useState(false)
  const [take, setTake] = useState(100)
  const [nextOpen, openNext] = useState<boolean>()
  const [saved, chooseSaved] = useState('')
  const [naming, ask] = useState(false)
  const [notice, tell] = useState('')
  const savedFilters = data.ledgerFilters ?? []
  const order = useListOrder()
  const sources = [...order('accounts', data.accounts), ...order('cards', data.cards)]
  const source = (id: string) => sources.find((a) => a.id === id)?.name
  const names = categoryNames(data)
  const now = today()
  const first = () => earliest([...sources, ...data.moves].map((x) => x.start)) ?? now
  const from =
      filter.period === 'all'
        ? first()
        : filter.period === 'year'
          ? now.slice(0, 4) + '-01-01'
          : filter.from || month + '-01',
    to = filter.period ? now : filter.to || (filter.from === '1900-01-01' && filter.status === 'pending' ? now : onDay(month, 31))
  function apply(p: Partial<typeof blank>) {
    setFilter({ ...filter, ...p })
    chooseSaved('')
    tell('')
    select([])
    setTake(100)
  }
  const duties = recurring ? [] : cardDuties(data, from, to)
  const estimates = new Map<Move, YieldEvent>()
  if (!recurring && !filter.basis) {
    const through = to > '2199-12-31' ? '2199-12-31' : to
    for (const e of unsettledYields(data, from, through)) estimates.set(plannedYield(e), e)
  }
  const debitDates = new Map(duties.map((e) => [e.item, e.pay]))
  const generated = [...debitDates.keys(), ...estimates.keys()]
  const categories = [
    ...new Set([...names, ...generated.map((m) => m.category), filter.category].filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, 'it'))
  const rows = allMoves(data)
    .concat(generated)
    .filter((m) => {
      if (filter.hideEstimates && estimates.has(m)) return false
      if (recurring && !m.frequency) return false
      if (filter.repeat && Boolean(m.frequency) !== (filter.repeat === 'yes')) return false
      if (
        filter.kind === 'invest'
          ? !m.investId
          : filter.kind &&
            (filter.kind !== (m.kind ?? (m.value < 0 ? 'expense' : 'income')) ||
              (filter.kind === 'adjustment' && m.investId))
      )
        return false

      if (filter.source && m.account !== filter.source && m.to !== filter.source) return false
      if (
        filter.category &&
        ![m.category, ...(m.splits ?? []).map((s) => s.category)].some(
          (c) => c === filter.category || c.startsWith(filter.category + ' / '),
        )
      )
        return false
      if (
        (filter.min && Math.abs(m.value) < cents(filter.min)) ||
        (filter.max && Math.abs(m.value) > cents(filter.max))
      )
        return false
      return [m.name, m.merchant, m.notes, m.category, m.tags?.join(' ')]
        .join(' ')
        .toLowerCase()
        .includes(filter.q.trim().toLowerCase())
    })
    .flatMap((item) => {
      const dates = recurring
        ? [item.start]
        : occurrences({ ...item, status: 'confirmed' }, filter.basis ? item.start : from, to)
      const relevant = filter.basis
        ? dates.filter((date) => {
            const booked = bookingDate(item, date)
            const day =
              item.to && filter.source === item.to && item.posting?.arrival ? item.posting.arrival : booked
            return (
              booked &&
              day &&
              day >= from &&
              day <= to &&
              item.status !== 'cancelled' &&
              item.status !== 'planned'
            )
          })
        : dates
      return relevant
        .map((date) => {
          const state: keyof typeof statusNames = recurring
            ? (item.status ?? 'confirmed')
            : stateAt(item, date, now)
          const estimate = estimates.get(item)
          const debit = debitDates.get(item)
          return {
            date,
            item,
            estimate,
            debit,
            key: (estimate ? 'estimate:' : '') + item.id + ':' + date,
            state,
          }
        })
        .filter((row) => !filter.status || (row.estimate ? 'estimate' : row.state) === filter.status)
    })
    .sort((a, b) => b.date.localeCompare(a.date))
  // Estimates and future dates stay in their own section, nearest first.
  const upcoming = recurring ? [] : rows.filter((r) => r.estimate || r.date > now).reverse()
  const past = recurring ? rows : rows.filter((r) => !r.estimate && r.date <= now)
  const activeFilters = Object.entries(filter).filter(
    ([k, v]) => v && k !== 'q' && k !== 'period' && (k !== 'to' || !filter.from),
  ).length
  const toCheck = upcoming.filter((r) => r.date <= now).length
  const showUpcoming = nextOpen ?? (!past.length || !!activeFilters || !!filter.q.trim())
  const nextTotal = upcoming
    .filter((r) => !r.item.to && r.state !== 'cancelled')
    .reduce((n, r) => n + r.item.value, 0)
  const totals = recurring ? undefined : listedTotals(past, filter.category)
  const narrowed = !!activeFilters || !!filter.q.trim()
  const pendingOnly = filter.from === '1900-01-01' && filter.status === 'pending'
  const nextVisible = showUpcoming ? upcoming.slice(0, take) : []
  const pastVisible = past.slice(0, take)
  const listed = showUpcoming ? rows : past
  const visible = [...nextVisible, ...pastVisible]
  const editable = visible.filter((r) => !r.estimate && !r.item.investId && !r.item.automaticStamp)
  const chosen = rows.filter(
    (r) => !r.estimate && !r.item.investId && !r.item.automaticStamp && checked.includes(r.key),
  )
  const canAssign =
    names.length > 0 && chosen.every(({ item: m }) => !m.splits?.length && !m.to && m.kind !== 'adjustment')
  async function bulk(assign: string, change: Move['status']) {
    let moves = data.moves
    for (const { date, item, state } of chosen) {
      const next = {
        ...changeState(
          item.frequency ? asSingle(item, date) : item,
          date,
          change === 'confirmed' && state === 'confirmed' ? undefined : change,
          now,
        ),
        category: (canAssign && assign) || item.category,
      }
      moves = replaceOccurrence(moves, item, date, 'one', next)
    }
    setBusy(true)
    if (await save({ ...data, moves })) {
      select([])
      editSelection(false)
    }
    setBusy(false)
  }
  async function toggle(m: Move) {
    const paused = !m.paused
    const missed =
      !paused && m.pausedFrom ? occurrences({ ...m, paused: false }, m.pausedFrom, before(now)) : []
    const patch = { paused, pausedFrom: paused ? now : undefined, skip: [...(m.skip ?? []), ...missed] }
    setBusy(true)
    await save({ ...data, moves: data.moves.map((item) => (item.id === m.id ? { ...m, ...patch } : item)) })
    setBusy(false)
  }
  function line({ item: m, date, key, state, estimate, debit }: (typeof rows)[number]) {
    const amount = m.to && m.to === filter.source ? -m.value : m.value
    const cat =
      m.splits?.map((s) => s.category).join(', ') ||
      m.category ||
      (m.to ? 'Giroconto' : 'Rettifica')
    const color = data.categories.find((c) => c.name === m.category)?.color
    const status = estimate
      ? 'Stimato'
      : m.paused && recurring
        ? 'In pausa'
        : m.end && m.end < now && recurring
          ? 'Terminata'
          : !recurring && date > now && m.status === 'confirmed'
            ? 'Confermato'
            : statusNames[state]
    const account = source(m.account) + (m.to ? ' → ' + source(m.to) : '')
    const open = () => {
      if (estimate) showDetail(estimate)
      else if (m.automaticStamp) props.go('cards', m.account)
      else if (m.investId) props.go(m.frequency ? 'plans' : 'trades')
      else setEdit({ date, move: m, series: recurring })
    }
    return (
      <div className="fin-ledger" key={key}>
        {estimate ? (
          <span title="Stima da verificare">≈</span>
        ) : m.automaticStamp ? (
          <span title="Calcolato alla chiusura">↗</span>
        ) : m.investId ? (
          <span title="Gestito in Investimenti">↗</span>
        ) : recurring ? (
          <Repeat2 size={16} />
        ) : (
          <label className="select-move">
            <input
              type="checkbox"
              aria-label={'Seleziona ' + m.name + ' ' + pretty(date)}
              checked={checked.includes(key)}
              onChange={(e) =>
                select(e.target.checked ? [...checked, key] : checked.filter((k) => k !== key))
              }
            />
          </label>
        )}
        <button className="fin-action fin-name" onClick={open}>
          <strong>{m.name}</strong>
          <small>
            {recurring ? rhythm(m) + ' · dal ' : ''}
            {pretty(date)}
            {estimate && date <= now && ' · Da verificare'}
            {debit && ' · Addebito ' + pretty(debit)}
            {!recurring &&
              date > now &&
              m.status === 'confirmed' &&
              ' · In previsione fino a questa data'}
            {recurring && m.end ? ' al ' + pretty(m.end) : ''}
            {m.merchant && m.merchant !== m.name ? ' · ' + m.merchant : ''}
            {!recurring && <PostingDetail item={m} date={date} now={now} />}
            <span className="fin-status"> · {account}</span>
          </small>
        </button>
        <span className="fin-truncate fin-category" title={cat}>
          {color && <i className="fin-dot" style={{ background: color }} />}
          {cat}
        </span>
        <span className="fin-truncate fin-source" title={account}>
          {account}
        </span>
        <span className="fin-value">
          <strong
            className={
              'amount fin-money ' +
              (m.status === 'cancelled' || m.to ? 'muted' : m.value > 0 ? 'positive' : 'negative')
            }
          >
            {m.estimated ? '≈ ' : ''}
            {amount > 0 ? '+' : ''}
            {money(amount)}
          </strong>
          <br />
          <small className="fin-sub">
            {m.frequency && !recurring && <Repeat2 size={12} />} {status}
          </small>
        </span>
        <div className="fin-row fin-tight fin-opts">
          {estimate || m.investId || m.automaticStamp ? null : recurring ? (
            <button
              className="icon"
              title={m.paused ? 'Riprendi da oggi' : 'Sospendi da oggi'}
              disabled={busy}
              onClick={() => void toggle(m)}
            >
              {m.paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
          ) : (
            <button
              className="icon"
              title="Duplica"
              aria-label={'Duplica ' + m.name}
              onClick={() => setEdit({ date, move: m, duplicate: true })}
            >
              <Copy size={15} />
            </button>
          )}
          <button
            className="icon"
            aria-label={
              (estimate
                ? 'Dettagli stima · '
                : m.automaticStamp
                  ? 'Gestisci sulla carta · '
                  : 'Modifica ') + m.name
            }
            onClick={open}
          >
            {estimate ? <Eye size={15} /> : <Pencil size={15} />}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="fin-stack">
      {detail &&
        (detail.date <= now ? (
          <Settlement data={data} save={save} event={detail} close={() => showDetail(undefined)} />
        ) : (
          <Modal title="Dettagli stima" onClose={() => showDetail(undefined)}>
            <div className="stack">
              <strong>{detail.name}</strong>
              <div className="between">
                <span>
                  {source(detail.account)} · {pretty(detail.date)}
                </span>
                <strong className="amount">{money(detail.sum)}</strong>
              </div>
              <StampDetails event={detail} expanded />
              <p>
                La stima è inclusa nelle previsioni. Dal {pretty(detail.date)} potrai collegare il movimento
                importato o registrare l’importo effettivo.
              </p>
            </div>
          </Modal>
        ))}
      {props.statement && (
        <div>
          <button onClick={() => props.go('reconcile', undefined, props.statement)}>
            Torna al confronto del {pretty(props.statement.date)}
          </button>
        </div>
      )}
      {!sources.length && (
        <AccountNotice onOpen={() => props.go('accounts')}>
          Aggiungi un conto per registrare movimenti e ricorrenze.
        </AccountNotice>
      )}
      <div className="fin-between">
        {recurring ? (
          <button
            className="primary"
            onClick={() => setEdit({ date: props.baselineDate ?? now, recurring: true })}
          >
            <Plus size={16} />
            Nuova ricorrenza
          </button>
        ) : pendingOnly ? (
          <strong>Operazioni in attesa</strong>
        ) : (
          <div className="fin-row">
            <select
              className="fin-period"
              aria-label="Periodo"
              value={filter.period}
              onChange={(e) => apply({ period: e.target.value as typeof filter.period, from: '', to: '' })}
            >
              {Object.entries(periodNames).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
            {!filter.period && (
              <Month
                month={month}
                setMonth={(m) => {
                  apply({ from: '', to: '' })
                  setMonth(m)
                }}
              />
            )}
          </div>
        )}
        <div className="fin-row">
          <span className="muted">
            {rows.length} {recurring ? 'serie' : rows.length === 1 ? 'movimento' : 'movimenti'}
          </span>
          {!recurring && !pendingOnly && !props.baselineDate && (
            <button onClick={() => props.go('settings', filter.source || undefined)}>
              <FileUp size={16} />
              Importa estratto conto
            </button>
          )}
        </div>
      </div>
      <div className="panel fin-stack">
        <div className={'fin-row fin-search' + (more ? '' : ' filters-closed')}>
          <label className="fin-grow">
            <input
              aria-label="Cerca movimenti"
              type="search"
              placeholder="Cerca descrizione, esercente, tag…"
              value={filter.q}
              onChange={(e) => apply({ q: e.target.value })}
            />
          </label>
          <label className="fin-grow">
            <select
              disabled={!sources.length}
              aria-label="Conto o carta"
              value={filter.source}
              onChange={(e) => apply({ source: e.target.value })}
            >
              <option value="">{sources.length ? 'Tutti gli strumenti' : 'Nessun conto'}</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="fin-grow">
            <select
              disabled={!categories.length}
              aria-label="Categoria"
              value={filter.category}
              onChange={(e) => apply({ category: e.target.value })}
            >
              <option value="">{categories.length ? 'Tutte le categorie' : 'Nessuna categoria'}</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button aria-expanded={more} onClick={() => setMore(!more)}>
            <SlidersHorizontal size={15} />
            Filtri{activeFilters > 0 && ' (' + activeFilters + ')'}
          </button>
          {Object.values(filter).some(Boolean) && (
            <button className="ghost" onClick={() => apply(blank)}>
              Azzera
            </button>
          )}
        </div>
        {more && (
          <div className="fin-row">
            {!recurring && (
              <>
                <label className="fin-grow">
                  Dal
                  <input type="date" value={from} onChange={(e) => apply({ period: '', from: e.target.value, to: filter.period ? to : filter.to })} />
                </label>
                <label className="fin-grow">
                  Al
                  <input type="date" value={to} onChange={(e) => apply({ period: '', from: filter.period ? from : filter.from, to: e.target.value })} />
                </label>
                <label className="fin-grow">
                  Intervallo basato su
                  <select
                    value={filter.basis}
                    onChange={(e) =>
                      apply({
                        basis: e.target.value,
                        status: filter.status === 'estimate' ? '' : filter.status,
                      })
                    }
                  >
                    <option value="">Data operazione</option>
                    <option value="booking">Data contabile</option>
                  </select>
                </label>
                <label className="fin-grow">
                  Frequenza
                  <select value={filter.repeat} onChange={(e) => apply({ repeat: e.target.value })}>
                    <option value="">Tutte</option>
                    <option value="yes">Ricorrenti</option>
                    <option value="no">Una tantum</option>
                  </select>
                </label>
                {!filter.basis && (
                  <label className="fin-check">
                    <input
                      type="checkbox"
                      checked={filter.hideEstimates}
                      onChange={(e) =>
                        apply({
                          hideEstimates: e.target.checked,
                          status: filter.status === 'estimate' ? '' : filter.status,
                        })
                      }
                    />
                    Nascondi stime bancarie
                  </label>
                )}
              </>
            )}
            <label className="fin-grow">
              Tipo
              <select value={filter.kind} onChange={(e) => apply({ kind: e.target.value })}>
                <option value="">Tutti</option>
                <option value="invest">Investimenti</option>
                {Object.entries(kindNames).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="fin-grow">
              Stato
              <select
                value={filter.status}
                onChange={(e) =>
                  apply({
                    status: e.target.value,
                    hideEstimates: e.target.value === 'estimate' ? false : filter.hideEstimates,
                  })
                }
              >
                <option value="">Tutti</option>
                {!recurring && !filter.basis && <option value="estimate">Stimato</option>}
                {Object.entries(statusNames).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="fin-grow">
              Minimo (€)
              <CashInput optional value={filter.min} set={(min) => apply({ min })} />
            </label>
            <label className="fin-grow">
              Massimo (€)
              <CashInput optional value={filter.max} set={(max) => apply({ max })} />
            </label>
          </div>
        )}
        {!recurring && !pendingOnly && (savedFilters.length > 0 || narrowed || filter.period) && (
          <div className="fin-row">
            {savedFilters.length > 0 && (
              <select
                className="fin-period"
                aria-label="Filtri salvati"
                value={saved}
                onChange={(e) => {
                  const next = savedFilters.find((f) => f.name === e.target.value)
                  if (!next) return apply(blank)
                  const { values, notice } = savedFilter(next, sources)
                  apply(values)
                  chooseSaved(next.name)
                  tell(notice)
                }}
              >
                <option value="">Filtri salvati</option>
                {savedFilters.map((f) => (
                  <option key={f.name}>{f.name}</option>
                ))}
              </select>
            )}
            {saved ? (
              <button
                className="icon"
                aria-label={'Elimina filtro ' + saved}
                onClick={async () => {
                  if (
                    confirm('Eliminare il filtro «' + saved + '»? I movimenti restano invariati.') &&
                    (await save({ ...data, ledgerFilters: savedFilters.filter((f) => f.name !== saved) }))
                  )
                    chooseSaved('')
                }}
              >
                <Trash2 size={16} />
              </button>
            ) : (
              (narrowed || filter.period) && (
                <button onClick={() => ask(true)}>
                  <Bookmark size={15} />
                  Salva filtro
                </button>
              )
            )}
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        {!recurring && (filter.from || filter.to || filter.period) && (
          <small>
            {pendingOnly
              ? 'Tutte le date fino al ' + pretty(to)
              : (filter.basis ? 'Data contabile' : 'Intervallo attivo') +
                ' dal ' +
                pretty(from) +
                ' al ' +
                pretty(to)}
          </small>
        )}
        {totals && narrowed && !!past.length && (
          <div className="fin-totals">
            <span>
              Uscite <b className="amount">{money(-totals.spending)}</b>
            </span>
            <span>
              Entrate <b className="amount">{money(totals.income)}</b>
            </span>
            <span>
              Netto{' '}
              <b className="amount">
                {totals.income > totals.spending ? '+' : ''}
                {money(totals.income - totals.spending)}
              </b>
            </span>
            <small>
              Fino a oggi, sui risultati trovati. Esclusi giroconti, rettifiche, acquisti di titoli e
              operazioni previste.
            </small>
          </div>
        )}
        {!rows.length ? (
          <div className="fin-row">
            <p className="muted">
              {recurring
                ? 'Nessuna ricorrenza.'
                : filter.period === 'all'
                  ? 'Nessun movimento nello storico.'
                  : 'Nessun movimento nel periodo selezionato.'}
            </p>
            {!recurring && !pendingOnly && narrowed && filter.period !== 'all' && (
              <button onClick={() => apply({ period: 'all', from: '', to: '' })}>
                <Search size={15} />
                Cerca in tutto lo storico
              </button>
            )}
          </div>
        ) : (
          <>
            {!recurring && editable.length > 0 && (
              <div className="fin-row">
                <label className="fin-check">
                  <input
                    type="checkbox"
                    checked={editable.every((r) => checked.includes(r.key))}
                    onChange={(e) => select(e.target.checked ? editable.map((r) => r.key) : [])}
                  />
                  {editable.length === listed.length
                    ? listed.length === 1
                      ? 'Seleziona movimento'
                      : 'Seleziona tutti (' + listed.length + ')'
                    : visible.length !== editable.length
                      ? 'Seleziona modificabili (' + editable.length + ' su ' + listed.length + ')'
                      : 'Seleziona i ' + editable.length + ' caricati su ' + listed.length}
                </label>
              </div>
            )}
            {!!chosen.length && (
              <div className="fin-selection fin-row">
                <strong aria-live="polite">
                  {chosen.length} {chosen.length === 1 ? 'selezionato' : 'selezionati'}
                </strong>
                <button className="primary" onClick={() => editSelection(true)}>
                  Modifica…
                </button>
                <button onClick={() => select([])}>Deseleziona</button>
              </div>
            )}
            {editingSelection && !!chosen.length && (
              <BulkEdit
                count={chosen.length}
                recurring={chosen.some((r) => r.item.frequency)}
                names={canAssign ? names : []}
                busy={busy}
                close={() => editSelection(false)}
                apply={bulk}
              />
            )}
            {!!upcoming.length && (
              <section className="fin-upcoming">
                <button
                  aria-expanded={showUpcoming}
                  onClick={() => {
                    openNext(!showUpcoming)
                    // Never keep a selection the person can no longer see.
                    if (showUpcoming) select(checked.filter((k) => past.some((r) => r.key === k)))
                  }}
                >
                  <ChevronDown size={16} />
                  <span>
                    In arrivo e stime ({upcoming.length})
                    {toCheck > 0 && <strong className="fin-check-note"> · {toCheck} da verificare</strong>}
                  </span>
                  <b className="amount">
                    {nextTotal > 0 ? '+' : ''}
                    {money(nextTotal)}
                  </b>
                </button>
                {showUpcoming && <div className="fin-divider">{nextVisible.map(line)}</div>}
              </section>
            )}
            {!!upcoming.length && !!past.length && <h2 className="fin-until">Movimenti fino a oggi</h2>}
            <div className="fin-divider">{pastVisible.map(line)}</div>
            {take < Math.max(past.length, showUpcoming ? upcoming.length : 0) && <button onClick={() => setTake(take + 100)}>Mostra altri</button>}
          </>
        )}
      </div>
      {naming && (
        <Modal title="Salva filtro" onClose={() => ask(false)}>
          <form
            className="fin-stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (
                !name ||
                (savedFilters.some((f) => f.name === name) && !confirm('Sostituire il filtro esistente?'))
              )
                return
              const filters = Object.fromEntries(
                Object.entries(filter).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])),
              )
              const next = replaceOrAppend(savedFilters, { name, filters }, (f) => f.name === name)
              if (await save({ ...data, ledgerFilters: next })) {
                chooseSaved(name)
                ask(false)
              }
            }}
          >
            <label>
              Nome
              <input name="name" required maxLength={60} />
            </label>
            <small className="muted">
              {filter.from || filter.to
                ? 'Il filtro conserva la ricerca, i filtri e le date scelte.'
                : 'Il filtro conserva la ricerca e i filtri. Il periodo resta relativo: ' +
                  (filter.period ? periodNames[filter.period].toLowerCase() : 'mese visualizzato') +
                  '.'}
            </small>
            <DraftActions>
              <button className="primary">Salva</button>
            </DraftActions>
          </form>
        </Modal>
      )}
      {edit && (
        <MoveForm
          {...props}
          {...edit}
          onClose={() => {
            setEdit(undefined)
            select([])
          }}
        />
      )}
    </div>
  )
}

type Category = Data['categories'][number]
const newCategory = { name: '', icon: '🏷️', color: '#11817c' }
function Categories({ data, save }: Props) {
  const [form, setForm] = useState<Category>(newCategory)
  const [original, setOriginal] = useState<string>()
  const [rule, setRule] = useState({ match: '', category: '', merchant: '' })
  const [error, setError] = useState('')
  const names = categoryNames(data)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const c = {
      ...form,
      name: form.name
        .split('/')
        .map((s) => s.trim())
        .join(' / '),
    }
    if (!c.name || c.name.split(' / ').some((s) => !s)) return setError('Inserisci il nome della categoria.')
    const next = original
      ? renameCategory(data, original, c)
      : { ...data, categories: [...data.categories, c] }
    const labels = next.categories.map((a) => a.name.toLowerCase())
    if (new Set(labels).size !== labels.length) return setError('Questa categoria esiste già.')
    if (await save(next)) {
      setForm(newCategory)
      setOriginal(undefined)
      setError('')
    }
  }
  function used(name: string) {
    const test = (s: string) => s === name || s.startsWith(name + ' / ')
    return (
      data.categories.some((c) => c.name !== name && test(c.name)) ||
      data.moves.some((m) => test(m.category) || m.splits?.some((s) => test(s.category))) ||
      data.budgets.some((b) => test(b.category)) ||
      data.rules.some((r) => test(r.category))
    )
  }
  async function addRule(e: FormEvent) {
    e.preventDefault()
    if (!rule.match.trim()) return
    if (await save({ ...data, rules: [...data.rules, { ...rule, match: rule.match.trim() }] }))
      setRule({ match: '', category: '', merchant: '' })
  }
  return (
    <div className="fin-bank-grid">
      <section className="panel fin-stack">
        <h2>Categorie e sottocategorie</h2>
        <button
          className="primary"
          onClick={() => {
            setOriginal('')
            setForm(newCategory)
            setError('')
          }}
        >
          <Plus size={15} />
          Nuova categoria
        </button>
        <div className="fin-divider">
          {[...data.categories]
            .sort((a, b) => a.name.localeCompare(b.name, 'it'))
            .map((c) => (
              <div className="fin-row fin-nowrap" key={c.name}>
                <span
                  className="fin-bank-icon"
                  style={{ background: c.color + '22', border: '1px solid ' + c.color + '66' }}
                >
                  {c.icon}
                </span>
                <span className="fin-grow fin-truncate" title={c.name}>
                  {c.name}
                </span>
                {!used(c.name) && (
                  <button
                    className="icon"
                    aria-label={'Elimina ' + c.name}
                    onClick={() => {
                      if (confirm('Eliminare ' + c.name + '?'))
                        void save({ ...data, categories: data.categories.filter((a) => a.name !== c.name) })
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <button
                  className="icon"
                  aria-label={'Modifica ' + c.name}
                  onClick={() => {
                    setOriginal(c.name)
                    setForm(c)
                    setError('')
                  }}
                >
                  <Pencil size={15} />
                </button>
              </div>
            ))}
        </div>
      </section>
      <section className="panel fin-stack">
        <h2>Regole automatiche</h2>
        <p className="muted">
          La prima corrispondenza nella descrizione suggerisce categoria ed esercente per i nuovi movimenti.
        </p>
        {!names.length && <p>Aggiungi una categoria per creare la prima regola.</p>}
        <form className="fin-stack" onSubmit={addRule}>
          <label>
            La descrizione contiene
            <input
              required
              placeholder="Es. ESSELUNGA"
              value={rule.match}
              onChange={(e) => setRule({ ...rule, match: e.target.value })}
            />
          </label>
          <label>
            Categoria
            <select
              required
              disabled={!names.length}
              value={rule.category}
              onChange={(e) => setRule({ ...rule, category: e.target.value })}
            >
              <option value="">Scegli una categoria</option>
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Esercente
            <input
              placeholder="Facoltativo"
              value={rule.merchant}
              onChange={(e) => setRule({ ...rule, merchant: e.target.value })}
            />
          </label>
          <DraftActions pending={!!(rule.match || rule.category || rule.merchant)}>
            <button className="primary" disabled={!names.length}>
              <Plus size={16} />
              Aggiungi regola
            </button>
          </DraftActions>
        </form>
        <div className="fin-divider">
          {data.rules.map((r, i) => (
            <div className="fin-row fin-nowrap" key={i}>
              <span className="fin-grow">
                {r.match} → {r.category}
                {r.merchant ? ' · ' + r.merchant : ''}
              </span>
              <button
                className="icon"
                aria-label={'Rimuovi regola ' + r.match}
                onClick={() => void save({ ...data, rules: data.rules.filter((_, idx) => i !== idx) })}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </section>
      {original !== undefined && (
        <Modal
          title={original ? 'Modifica categoria' : 'Nuova categoria'}
          onClose={() => setOriginal(undefined)}
        >
          <form className="fin-stack" onSubmit={submit}>
            <label>
              Nome
              <input
                placeholder="Es. Casa / Mutuo"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <span className="fin-sub">
              Separa le sottocategorie con una barra, ad esempio “Casa / Mutuo”. La modifica del nome aggiorna
              anche lo storico e i budget.
            </span>
            <div className="fin-fields">
              <label>
                Emoji
                <input
                  maxLength={10}
                  required
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                />
              </label>
              <label>
                Colore
                <input
                  type="color"
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                />
              </label>
            </div>
            <DraftActions error={error}>
              <button className="primary">Salva categoria</button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </div>
  )
}

function BulkEdit({
  count,
  recurring,
  names,
  busy,
  close,
  apply,
}: {
  count: number
  recurring: boolean
  names: string[]
  busy: boolean
  close: () => void
  apply: (category: string, status: Move['status']) => Promise<void>
}) {
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState<Move['status']>()
  const scope = count + (count === 1 ? ' movimento' : ' movimenti')
  return (
    <Modal
      sheet
      title={'Modifica ' + scope}
      onClose={() => {
        if (!busy) close()
      }}
    >
      <div className="fin-stack">
        {recurring && <small>Per le ricorrenze verranno modificate solo le date selezionate.</small>}
        <label>
          Cambia categoria
          <select
            disabled={!names.length || busy}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Lascia invariata</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        {!names.length && (
          <small>
            Per cambiare categoria servono categorie disponibili e una selezione senza giroconti, rettifiche o
            movimenti suddivisi.
          </small>
        )}
        <label>
          Cambia stato
          <select
            disabled={busy}
            value={status ?? ''}
            onChange={(e) => setStatus((e.target.value as Move['status']) || undefined)}
          >
            <option value="">Lascia invariato</option>
            {Object.entries(statusNames).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <div role="status">
          Categoria {category ? '→ ' + category : 'invariata'} · Stato{' '}
          {status ? '→ ' + statusNames[status] : 'invariato'}
        </div>
        {status === 'pending' && (
          <small>Le righe resteranno in attesa fino alla conferma manuale o all’abbinamento bancario.</small>
        )}
        {status === 'cancelled' && (
          <small>I movimenti annullati restano nel registro ma sono esclusi dai saldi e dai totali.</small>
        )}
        <button
          className="primary"
          disabled={busy || (!category && !status)}
          onClick={() => apply(category, status)}
        >
          Applica a {scope}
        </button>
      </div>
    </Modal>
  )
}

function PostingDetail({ item, date, now }: { item: Move; date: string; now: string }) {
  const due = bookingDate(item, date)
  const p = item.posting
  if (item.status === 'cancelled') return null
  const via =
    p?.origin === 'bank'
      ? 'Estratto conto'
      : item.investId
        ? 'Regolamento'
        : item.status === 'pending'
          ? 'Automatica'
          : 'Manuale'
  return (
    <>
      {due && (p?.date || p?.days !== undefined) && ' · ' + via + ' ' + pretty(due)}
      {!due && ' · Conferma manuale'}
      {p?.arrival &&
        ' · ' +
          (due && due <= now && p.arrival > now ? 'In transito fino al ' : 'Accredito ') +
          pretty(p.arrival)}
    </>
  )
}
