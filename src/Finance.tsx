import { useState, type FormEvent, type ComponentProps } from 'react'
import { Copy, Pause, Pencil, Play, Plus, Repeat2, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { Data, Move, Props } from './types'
import { allMoves, cents, money, occurrences, onDay, today } from './model'
import { AccountNotice, Modal, Month } from './ui'
import { MoveForm, CashInput, kindNames, pretty, rhythm, statusNames } from './MoveForm'
import { asSingle, before, categoryNames, renameCategory, replaceOccurrence } from './financeOps'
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
}
type Edit = Pick<ComponentProps<typeof MoveForm>, 'date' | 'move' | 'duplicate' | 'series' | 'recurring'>
function Ledger(props: Props) {
  const { data, save, month, setMonth } = props
  const recurring = props.page === 'recurring'
  const [filter, setFilter] = useState({ ...blank, q: props.focusAccount ?? '' })
  const [edit, setEdit] = useState<Edit>()
  const [checked, select] = useState<string[]>([])
  const [more, setMore] = useState(false)
  const [assign, setAssign] = useState('')
  const [change, setChange] = useState<Move['status']>()
  const [busy, setBusy] = useState(false)
  const [take, setTake] = useState(100)
  const sources = [...data.accounts, ...data.cards]
  const source = (id: string) => sources.find((a) => a.id === id)?.name
  const names = categoryNames(data)
  const now = today()
  const from = filter.from || month + '-01',
    to = filter.to || onDay(month, 31)
  function apply(p: Partial<typeof blank>) {
    setFilter({ ...filter, ...p })
    select([])
    setTake(100)
  }
  const rows = allMoves(data)
    .filter((m) => {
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
      const dates = recurring ? [item.start] : occurrences({ ...item, status: 'confirmed' }, from, to)
      return dates
        .map((date) => {
          const state: keyof typeof statusNames =
            item.status === 'cancelled'
              ? 'cancelled'
              : !recurring && date > now
                ? 'planned'
                : (item.status ?? 'confirmed')
          return { date, item, key: item.id + ':' + date, state }
        })
        .filter((row) => !filter.status || row.state === filter.status)
    })
    .sort((a, b) => b.date.localeCompare(a.date))
  const visible = rows.slice(0, take)
  const editable = visible.filter((r) => !r.item.investId)
  const chosen = rows.filter((r) => !r.item.investId && checked.includes(r.key))
  const canAssign =
    names.length > 0 && chosen.every(({ item: m }) => !m.splits?.length && !m.to && m.kind !== 'adjustment')
  async function bulk() {
    let moves = data.moves
    for (const { date, item } of chosen) {
      const next = {
        ...(item.frequency ? asSingle(item, date) : item),
        category: (canAssign && assign) || item.category,
        status: change || item.status,
      }
      moves = replaceOccurrence(moves, item, date, 'one', next)
    }
    setBusy(true)
    if (await save({ ...data, moves })) {
      select([])
      setAssign('')
      setChange(undefined)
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
  return (
    <div className="fin-stack">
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
        ) : (
          <Month
            month={month}
            setMonth={(m) => {
              apply({ from: '', to: '' })
              setMonth(m)
            }}
          />
        )}
        <span className="muted">
          {rows.length} {recurring ? 'serie' : 'movimenti'}
        </span>
      </div>
      <div className="panel fin-stack">
        <div className="fin-row">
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
              disabled={!names.length}
              aria-label="Categoria"
              value={filter.category}
              onChange={(e) => apply({ category: e.target.value })}
            >
              <option value="">{names.length ? 'Tutte le categorie' : 'Nessuna categoria'}</option>
              {names.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button aria-expanded={more} onClick={() => setMore(!more)}>
            <SlidersHorizontal size={15} />
            Filtri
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
                  <input type="date" value={from} onChange={(e) => apply({ from: e.target.value })} />
                </label>
                <label className="fin-grow">
                  Al
                  <input type="date" value={to} onChange={(e) => apply({ to: e.target.value })} />
                </label>
                <label className="fin-grow">
                  Frequenza
                  <select value={filter.repeat} onChange={(e) => apply({ repeat: e.target.value })}>
                    <option value="">Tutte</option>
                    <option value="yes">Ricorrenti</option>
                    <option value="no">Una tantum</option>
                  </select>
                </label>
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
              <select value={filter.status} onChange={(e) => apply({ status: e.target.value })}>
                <option value="">Tutti</option>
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
        {!recurring && (filter.from || filter.to) && (
          <small>
            Intervallo attivo dal {pretty(from)} al {pretty(to)}
          </small>
        )}
        {!rows.length ? (
          <p className="muted">
            {recurring ? 'Nessuna ricorrenza.' : 'Nessun movimento nel periodo selezionato.'}
          </p>
        ) : (
          <>
            {!recurring && (
              <div className="fin-row">
                <label className="fin-check">
                  <input
                    type="checkbox"
                    disabled={!editable.length}
                    checked={!!editable.length && editable.every((r) => checked.includes(r.key))}
                    onChange={(e) => select(e.target.checked ? editable.map((r) => r.key) : [])}
                  />
                  Seleziona visibili{visible.length !== editable.length ? ' modificabili' : ''}
                </label>
                {!!chosen.length && (
                  <>
                    <span className="fin-sub">{chosen.length} selezionati</span>
                    {!change && !(canAssign && assign) && (
                      <small>
                        {canAssign
                          ? 'Scegli una categoria o uno stato da applicare.'
                          : 'Scegli uno stato da applicare.'}
                      </small>
                    )}
                    {canAssign && (
                      <label className="fin-grow">
                        <select
                          aria-label="Assegna categoria"
                          value={assign}
                          onChange={(e) => setAssign(e.target.value)}
                        >
                          <option value="">Mantieni categoria</option>
                          {names.map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="fin-grow">
                      <select
                        aria-label="Cambia stato"
                        value={change ?? ''}
                        onChange={(e) => setChange(e.target.value as Move['status'])}
                      >
                        <option value="">Mantieni stato</option>
                        {Object.entries(statusNames).map(([v, n]) => (
                          <option value={v} key={v}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button disabled={busy || (!change && !(canAssign && assign))} onClick={bulk}>
                      Applica
                    </button>
                  </>
                )}
              </div>
            )}
            <div className="fin-divider">
              {visible.map(({ item: m, date, key, state }) => {
                const amount = m.to && m.to === filter.source ? -m.value : m.value
                const cat =
                  m.splits?.map((s) => s.category).join(', ') ||
                  m.category ||
                  (m.to ? 'Giroconto' : 'Rettifica')
                const color = data.categories.find((c) => c.name === m.category)?.color
                const status =
                  m.paused && recurring
                    ? 'In pausa'
                    : m.end && m.end < now && recurring
                      ? 'Terminata'
                      : statusNames[state]
                const account = source(m.account) + (m.to ? ' → ' + source(m.to) : '')
                return (
                  <div className="fin-ledger" key={key}>
                    {m.investId ? (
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
                    <button
                      className="fin-action fin-name"
                      onClick={() =>
                        m.investId
                          ? props.go(m.frequency ? 'plans' : 'trades')
                          : setEdit({ date, move: m, series: recurring })
                      }
                    >
                      <strong>{m.name}</strong>
                      <small>
                        {recurring ? rhythm(m) + ' · dal ' : ''}
                        {pretty(date)}
                        {recurring && m.end ? ' al ' + pretty(m.end) : ''}
                        {m.merchant && m.merchant !== m.name ? ' · ' + m.merchant : ''}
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
                      {m.investId ? null : recurring ? (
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
                        aria-label={'Modifica ' + m.name}
                        onClick={() =>
                          m.investId
                            ? props.go(m.frequency ? 'plans' : 'trades')
                            : setEdit({ date, move: m, series: recurring })
                        }
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            {take < rows.length && <button onClick={() => setTake(take + 100)}>Mostra altri</button>}
          </>
        )}
      </div>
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
          <button className="primary" disabled={!names.length}>
            <Plus size={16} />
            Aggiungi regola
          </button>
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
            {error && (
              <div role="alert" className="negative">
                {error}
              </div>
            )}
            <button className="primary">Salva categoria</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
