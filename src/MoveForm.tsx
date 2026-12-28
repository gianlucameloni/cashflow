import { useListOrder } from './ListOrderControl'
import { fundAt, validateFunds } from './funds'
import { useContext, useRef, useState, type FormEvent, type RefObject } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { Props, Move, Frequency } from './types'
import { SuggestionField } from './SuggestionField'
import { Timing } from './Booking'
import { defaultDestination, defaultSource, useFor } from './defaults'
import { bookingDate, ruleFor, stateAt, changeState } from './posting'
import {
  isStatementDuty,
  cardCycle,
  cardAt,
  paymentDate,
  cents,
  money,
  occurrences,
  today,
  uid,
} from './model'
import { DraftActions, HelpTip, Modal, PrivateInput, ScreenContext } from './ui'
import {
  addCategories,
  asSingle,
  categoryNames,
  effectiveOccurrence,
  replaceOccurrence,
  suggest,
  type Scope,
} from './financeOps'
import './finance.css'

type FormProps = Props & {
  date: string
  onClose: () => void
  move?: Move
  duplicate?: boolean
  recurring?: boolean
  source?: string
  series?: boolean
}

export const euro = (n: number) => (n / 100).toFixed(2).replace('.', ',')
export const pretty = (s: string) => s.split('-').reverse().join('/')
export const kindNames = {
  expense: 'Uscita',
  income: 'Entrata',
  refund: 'Rimborso',
  transfer: 'Giroconto',
  adjustment: 'Rettifica',
}
type Kind = keyof typeof kindNames
const costNames = { variable: 'Variabile', fixed: 'Fissa', optional: 'Discrezionale' }
const mainKinds = ['expense', 'income', 'transfer'] as const
export const statusNames = {
  confirmed: 'Contabilizzato',
  pending: 'In attesa',
  planned: 'Previsto',
  cancelled: 'Annullato',
}
export const periods: Record<Frequency, string> = {
  daily: 'giorni',
  weekly: 'settimane',
  monthly: 'mesi',
  yearly: 'anni',
}
const presets: Record<string, string> = {
  '': 'Una volta',
  'daily-1': 'Ogni giorno',
  'weekly-1': 'Ogni settimana',
  'weekly-2': 'Ogni due settimane',
  'monthly-1': 'Ogni mese',
  'monthly-2': 'Ogni due mesi',
  'monthly-3': 'Ogni trimestre',
  'monthly-6': 'Ogni semestre',
  'yearly-1': 'Ogni anno',
  custom: 'Personalizzata',
}
export function rhythm(m: Move) {
  if (!m.frequency) return presets['']
  return presets[m.frequency + '-' + (m.interval ?? 1)] ?? 'Ogni ' + m.interval + ' ' + periods[m.frequency]
}

export function CashInput({
  value,
  set,
  negative = false,
  optional = false,
  placeholder = '0,00',
  autoFocus,
}: {
  autoFocus?: boolean
  value: string
  set: (v: string) => void
  negative?: boolean
  optional?: boolean
  placeholder?: string
}) {
  return (
    <PrivateInput
      inputMode="decimal"
      className="amount"
      required={!optional}
      autoFocus={autoFocus}
      value={value}
      pattern={(negative ? '-?' : '') + '[0-9]+([,.][0-9]{1,2})?'}
      placeholder={placeholder}
      title="Importo in euro con al massimo due decimali, senza separatori delle migliaia"
      onChange={(e) => set(e.target.value)}
    />
  )
}

export function MoveForm(props: FormProps) {
  const { move, duplicate, date, series, onClose, go, data } = props
  const editing = duplicate ? undefined : move
  const [scope, setScope] = useState<Scope>(editing?.frequency ? (series ? 'future' : 'one') : 'series')
  const [cutover, chooseDate] = useState(today())
  const pivot =
    editing?.frequency && series && scope === 'future'
      ? cutover && effectiveOccurrence(editing, cutover)
      : date
  if (!editing && ![...data.accounts, ...data.cards].some((a) => !a.archived)) {
    return (
      <Modal title={props.recurring ? 'Nuova ricorrenza' : 'Nuovo movimento'} onClose={onClose}>
        <div className="fin-stack">
          <p>
            Per registrare un movimento o una ricorrenza, aggiungi un conto o riattivane uno da Mostra
            archivio.
          </p>
          <button
            className="primary"
            onClick={() => {
              onClose()
              go('accounts')
            }}
          >
            Vai ai conti
          </button>
        </div>
      </Modal>
    )
  }
  const title = duplicate
    ? 'Duplica movimento'
    : editing
      ? 'Modifica movimento'
      : props.recurring
        ? 'Nuova ricorrenza'
        : 'Nuovo movimento'
  const source =
    props.source ??
    defaultSource(data, { use: 'expense', date })
  let init: Move = move ?? {
    id: uid(),
    name: '',
    category: '',
    start: date,
    account: source,
    value: 0,
    frequency: props.recurring ? 'monthly' : undefined,
  }
  if (duplicate)
    init = {
      ...asSingle(init, today()),
      posting: undefined,
      status: undefined,
      batch: undefined,
      yieldKey: undefined,
      valueDate: undefined,
    }
  if (scope !== 'series' && pivot) init = { ...init, start: pivot }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="fin-stack">
        {editing?.frequency && (
          <label>
            Applica le modifiche a
            <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
              {!series && <option value="one">Solo il {pretty(date)}</option>}
              <option value="future">
                {series ? 'Da oggi o da una data futura' : 'Dal ' + pretty(date) + ' in poi'}
              </option>
              <option value="series">Correzione storica · tutta la serie</option>
            </select>
          </label>
        )}
        {series && scope === 'future' && (
          <label>
            Modifica dal
            <input type="date" min={today()} value={cutover} onChange={(e) => chooseDate(e.target.value)} />
            <small>
              Scegli la decorrenza prima di modificare i campi. Viene proposta la prima occorrenza utile.
            </small>
          </label>
        )}
        {pivot && (!series || scope !== 'future' || cutover >= today()) ? (
          <Editor key={scope + pivot} {...props} date={pivot} move={editing} scope={scope} init={init} />
        ) : (
          <div role="status">
            Nessuna occorrenza disponibile da questa data. Per modificare una serie terminata scegli la
            correzione storica.
          </div>
        )}
      </div>
    </Modal>
  )
}

function Editor({ init, scope, data, save, move, source, date, onClose }: FormProps & { init: Move; scope: Scope }) {
  const { privateMode } = useContext(ScreenContext)
  const order = useListOrder()
  const [draft, setDraft] = useState(init)
  // The type can propose another account until one is chosen.
  const [picked, pick] = useState(!!move || !!source)
  const [value, setValue] = useState(
    init.value ? euro(init.kind === 'adjustment' ? init.value : Math.abs(init.value)) : '',
  )
  const [parts, setParts] = useState<{ category: string; value: string; asset?: string }[]>(
    init.splits?.map((s) => ({ asset: s.asset, category: s.category, value: euro(Math.abs(s.value)) })) ?? [],
  )
  const [tags, setTags] = useState(init.tags?.join(', ') ?? '')
  const [custom, setCustom] = useState(
    Boolean(init.frequency && !presets[init.frequency + '-' + (init.interval ?? 1)]),
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const timing = useRef<HTMLDetailsElement>(null)
  const details = useRef<HTMLDetailsElement>(null)
  // Explain an error next to its field, even if the section was closed.
  function reveal(section: RefObject<HTMLDetailsElement | null>, message: string) {
    if (section.current) {
      section.current.open = true
      section.current.scrollIntoView({ block: 'nearest' })
    }
    setError(message)
  }
  const [focusAmount] = useState(() => !move && matchMedia('(pointer: fine)').matches)
  const kind = draft.kind ?? (draft.value > 0 ? 'income' : 'expense')
  const transfer = kind === 'transfer'
  const simple = transfer || kind === 'adjustment'
  const sources = [
    ...order('accounts', data.accounts),
    ...(simple || kind === 'income' ? [] : order('cards', data.cards)),
  ].filter((a) => !a.archived || a.id === move?.account)
  const destinations = order('accounts', data.accounts).filter(
    (a) => a.id !== draft.account && (!a.archived || a.id === move?.to),
  )
  const needsSecondAccount = transfer && !destinations.some((to) => sources.some((from) => from.id !== to.id))
  const blocked = !sources.length || needsSecondAccount
  const original = data.cards.find((c) => c.id === draft.account)
  const card = original && cardAt(original, draft.start)
  const rule = suggest(data, draft.name)
  const categories = categoryNames(data)
  const frequency = draft.frequency
  const split = !simple && parts.length > 0
  const delta = cents(value) - parts.reduce((sum, p) => sum + cents(p.value), 0)
  const patch = (p: Partial<Move>) => setDraft({ ...draft, ...p })
  const defaults = ruleFor(data, draft.account)
  const recurring = !!frequency && scope !== 'one'
  const defaultStatus =
    kind === 'adjustment' || move
      ? 'confirmed'
      : kind === 'income' || kind === 'refund'
        ? defaults.incoming
        : defaults.outgoing
  const status = draft.status ?? (draft.start > today() && !frequency ? 'planned' : defaultStatus)
  const posting = { ...draft.posting }
  if (!move && !draft.posting && status === 'pending' && defaults.days !== undefined) {
    posting.days = defaults.days
    posting.weekdays = defaults.weekdays
  }
  if (card && !move && defaults.byBooking) posting.byBooking = true
  if (!card) delete posting.byBooking
  if (!transfer || recurring) delete posting.arrival
  if (recurring) {
    delete posting.date
    delete posting.origin
  }
  // Decide once. Typing a future date must not move the fields below it.
  const [openTiming] = useState(
    () =>
      status !== 'confirmed' ||
      !!(init.posting?.date || init.posting?.arrival || init.valueDate || init.estimated) ||
      !!(init.nextBudgetMonth || init.statementDuty),
  )
  const current = { ...draft, status, posting, frequency: recurring ? frequency : undefined }
  const due = bookingDate(current, draft.start)
  const settled =
    status === 'pending' &&
    !recurring &&
    !!due &&
    due <= today() &&
    draft.start <= today() &&
    !!move &&
    move.status === 'pending' &&
    draft.posting === init.posting
  const cycle = original && draft.start ? cardCycle(original, current, draft.start) : undefined
  const payment = card && cycle ? paymentDate(data, original!, draft.start, cycle) : undefined
  const last =
    !move && data.booking?.suggest && draft.name.trim().length >= 3 && kind === 'expense'
      ? data.moves
          .filter(
            (m) =>
              m.name.toLowerCase() === draft.name.trim().toLowerCase() &&
              m.value < 0 &&
              !m.to &&
              !m.splits &&
              !m.frequency &&
              !m.investId &&
              stateAt(m, m.start, today()) === 'confirmed' &&
              sources.some((a) => a.id === m.account && !a.archived && a.start <= draft.start),
          )
          .sort((a, b) => b.start.localeCompare(a.start))[0]
      : undefined
  const [fundId, chooseFund] = useState('')
  const [portion, setPortion] = useState('')
  const funds =
    !move &&
    kind === 'expense' &&
    !frequency &&
    draft.start &&
    draft.start.length === 10 &&
    draft.start < '2200' &&
    status !== 'cancelled'
      ? (data.funds ?? []).filter(
          (f) =>
            f.account === (card?.account ?? draft.account) &&
            f.start <= draft.start &&
            fundAt(f, draft.start) > 0,
        )
      : []
  const fund = funds.find((f) => f.id === fundId)
  const linked =
    move &&
    data.funds?.filter((f) =>
      f.changes.some((c) => c.move === move.id && (scope !== 'one' || c.date === date)),
    )
  async function commit(next: Move | undefined) {
    if (
      next &&
      move?.frequency &&
      (scope === 'series' || (scope === 'future' && date < today())) &&
      !confirm('Questa correzione ricalcola anche i movimenti passati e i relativi addebiti. Continuare?')
    )
      return
    const moves = move
      ? replaceOccurrence(data.moves, move, date, scope, next)
      : next
        ? [...data.moves, next]
        : data.moves
    const names = next?.splits?.map((s) => s.category) ?? (next ? [next.category] : [])
    setBusy(true)
    try {
      const ledger = addCategories({ ...data, moves }, names)
      if (next && fund) {
        const used = portion.trim() ? cents(portion) : Math.min(-next.value, fundAt(fund, next.start))
        if (!(used > 0)) return reveal(details, 'Verifica la quota coperta dal fondo.')
        const change = { date: next.start, value: -used, move: next.id }
        ledger.funds = data.funds?.map((f) =>
          f.id === fund.id ? { ...f, changes: [...f.changes, change] } : f,
        )
      }
      try {
        validateFunds(ledger)
      } catch (e) {
        return setError((e as Error).message)
      }
      if (await save(ledger)) onClose()
      else setError('')
    } finally {
      setBusy(false)
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    const n = cents(value)
    if (!n || !draft.name.trim()) return setError('Inserisci la descrizione e un importo diverso da zero.')
    if (!sources.some((a) => a.id === draft.account)) return setError('Scegli un conto valido.')
    if (transfer && !destinations.some((a) => a.id === draft.to))
      return setError('Seleziona un secondo conto per il giroconto.')
    if (transfer && destinations.some((a) => a.id === draft.to && a.start > draft.start))
      return setError('La data precede il saldo iniziale del conto di destinazione.')
    if (posting.arrival && posting.arrival < (due ?? draft.start))
      return reveal(timing, 'L’accredito non può precedere l’addebito.')
    if (scope === 'future' && draft.start < date)
      return setError('Per cambiare le date precedenti modifica tutta la serie.')
    const sign = transfer || kind === 'expense' ? -1 : 1
    const splits = split
      ? parts.map((p) => ({
          category: p.category.trim(),
          asset: kind === 'expense' ? p.asset : undefined,
          value: sign * cents(p.value),
        }))
      : undefined
    if (splits && (delta !== 0 || splits.some((s) => !s.category || !s.value)))
      return setError('Verifica che ogni quota abbia una categoria e che il totale coincida con l’importo.')
    const category = simple
      ? ''
      : (splits?.[0]?.category ?? (draft.category.trim() || rule?.category || 'Altro'))
    if (privateMode) {
      if (!confirm('Mostrare gli importi per verificare il movimento?')) return
      const summary = [
        pretty(draft.start) + ' · ' + draft.name.trim(),
        sources.find((a) => a.id === draft.account)?.name +
          (transfer ? ' → ' + destinations.find((a) => a.id === draft.to)?.name : ''),
        money(sign * n),
        ...(splits ?? []).map((s) => s.category + ' · ' + money(s.value)),
        'Salvare il movimento?',
      ]
      if (!confirm(summary.join('\n'))) return
    }
    void commit({
      ...draft,
      posting: Object.values(posting).some((v) => v !== undefined) ? posting : undefined,
      nextBudgetMonth: kind === 'income' && draft.nextBudgetMonth ? true : undefined,
      statementDuty: card && kind === 'expense' ? draft.statementDuty : undefined,
      valueDate: card || frequency ? undefined : draft.valueDate,
      kind,
      status,
      name: draft.name.trim(),
      value: sign * n,
      category,
      splits,
      cost: kind === 'expense' ? (draft.cost ?? 'variable') : undefined,
      merchant: simple ? undefined : draft.merchant?.trim() || rule?.merchant,
      tags: [
        ...new Set(
          tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ],
      to: transfer ? draft.to : undefined,
      frequency: scope === 'one' ? undefined : frequency,
      interval: frequency ? (draft.interval ?? 1) : undefined,
      end: frequency ? draft.end || undefined : undefined,
      skip: frequency ? draft.skip : undefined,
      paused: frequency ? draft.paused : undefined,
      pausedFrom: frequency ? draft.pausedFrom : undefined,
      anchorDay:
        frequency && draft.start === init.start && frequency === init.frequency ? draft.anchorDay : undefined,
    })
  }
  function remove() {
    const question =
      scope === 'one'
        ? 'Saltare questa occorrenza?'
        : scope === 'future'
          ? 'Eliminare questa occorrenza e le successive?'
          : move?.frequency
            ? 'Eliminare tutta la serie, incluso lo storico?'
            : 'Eliminare questo movimento?'
    if (confirm(question)) void commit(undefined)
  }
  const impacts =
    move?.frequency &&
    scope !== 'one' &&
    draft.start &&
    (!custom || draft.interval) &&
    (!draft.end || draft.end >= draft.start)
      ? occurrences(
          {
            ...draft,
            paused: false,
            status: 'confirmed',
            anchorDay:
              frequency === init.frequency && draft.start === init.start
                ? (move.anchorDay ?? +move.start.slice(-2))
                : undefined,
          },
          draft.start,
          draft.end || '2199-12-31',
          3,
        )
      : []
  function chooseKind(k: Kind) {
    const bankOnly = k === 'transfer' || k === 'income' || k === 'adjustment'
    const account = picked
      ? bankOnly && card
        ? card.account
        : draft.account
      : defaultSource(data, { use: useFor(k), date, banks: bankOnly ? data.accounts : undefined })
    const to = k === 'transfer' && !move ? defaultDestination(data, account, date) : undefined
    patch({ kind: k, account, to })
    if (k !== 'adjustment') setValue(value.replace(/^-/, ''))
  }
  const tagCount = tags.split(',').filter((t) => t.trim()).length
  const timingSummary = [
    statusNames[settled ? 'confirmed' : status],
    status === 'confirmed' && posting.date && 'contabile ' + pretty(posting.date),
    posting.arrival && 'accredito ' + pretty(posting.arrival),
    !card && !frequency && draft.valueDate && 'valuta ' + pretty(draft.valueDate),
    draft.estimated && 'importo stimato',
    kind === 'income' && draft.nextBudgetMonth && 'budget successivo',
  ]
    .filter(Boolean)
    .join(' · ')
  const detailSummary = [
    kind === 'expense' && costNames[draft.cost ?? 'variable'],
    fund?.name,
    tagCount > 0 && tagCount + ' tag',
    draft.notes?.trim() && 'nota',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <form
      className="fin-stack move-form"
      onSubmit={submit}
      onInvalidCapture={(e) => {
        // A closed section hides the message, and Safari then skips the field altogether.
        const field = e.target as HTMLInputElement
        const section = field.closest('details')
        if (!section || section.open) return
        section.open = true
        if (field.form?.querySelector('input:invalid, select:invalid, textarea:invalid') === field)
          requestAnimationFrame(() => {
            field.focus()
            field.reportValidity()
          })
      }}
    >
      <div className="fin-fields">
        <fieldset className="move-kind fin-wide">
          <legend>Tipo</legend>
          {mainKinds.map((k) => (
            <label key={k}>
              <input
                type="radio"
                name="move-kind"
                value={k}
                checked={kind === k}
                onChange={() => chooseKind(k)}
              />
              {kindNames[k]}
            </label>
          ))}
          <select
            aria-label="Altri tipi"
            className={mainKinds.some((k) => k === kind) ? undefined : 'chosen'}
            value={mainKinds.some((k) => k === kind) ? '' : kind}
            onChange={(e) => e.target.value && chooseKind(e.target.value as Kind)}
          >
            <option value="" hidden>
              Altro…
            </option>
            <option value="refund">{kindNames.refund}</option>
            <option value="adjustment">{kindNames.adjustment}</option>
          </select>
        </fieldset>
        <label className="fin-wide move-amount">
          Importo (€)
          <CashInput negative={kind === 'adjustment'} value={value} set={setValue} autoFocus={focusAmount} />
        </label>
        <label className="fin-wide">
          Descrizione
          <input
            required
            maxLength={100}
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder={kind === 'income' ? 'Es. Stipendio' : 'Es. Spesa settimanale'}
          />
        </label>
        {last && (draft.account !== last.account || draft.category !== last.category) && (
          <button
            className="fin-wide"
            type="button"
            onClick={() => {
              pick(true)
              patch({ account: last.account, category: last.category })
            }}
          >
            Usa come l’ultima volta · {sources.find((a) => a.id === last.account)?.name} · {last.category}
          </button>
        )}
        {blocked && (
          <p className="fin-wide" role="status">
            {!sources.length
              ? 'Per questa operazione aggiungi o riattiva un conto in Conti.'
              : 'Per un giroconto servono due conti diversi. Aggiungi o riattiva un altro conto in Conti.'}
          </p>
        )}
        <label>
          {transfer ? 'Da' : 'Conto o carta'}
          <select
            required
            disabled={!sources.length}
            value={draft.account}
            onChange={(e) => {
              pick(true)
              const account = e.target.value
              patch({ account, to: draft.to === account ? undefined : draft.to })
            }}
          >
            <option value="">{sources.length ? 'Scegli…' : 'Nessun conto attivo'}</option>
            {sources.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {'pay' in a ? ' · Carta' : ''}
              </option>
            ))}
          </select>
        </label>
        {transfer && (
          <label>
            A
            <select
              required
              disabled={blocked}
              value={draft.to ?? ''}
              onChange={(e) => patch({ to: e.target.value })}
            >
              <option value="">{blocked ? 'Nessun altro conto' : 'Scegli…'}</option>
              {destinations.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {frequency && scope !== 'one' ? 'Prima data' : 'Data'}
          <input
            type="date"
            required
            min={sources.find((a) => a.id === draft.account)?.start}
            value={draft.start}
            onChange={(e) => patch({ start: e.target.value })}
          />
        </label>

        {card && payment && due && (
          <span className="fin-sub fin-wide">
            Addebito previsto il {pretty(payment)} su {data.accounts.find((a) => a.id === card.account)?.name}
          </span>
        )}
        {!simple && (
          <>
            {!split && (
              <SuggestionField
                label="Categoria"
                options={categories}
                value={draft.category}
                placeholder={rule?.category || 'Altro'}
                onChange={(category) => patch({ category })}
              />
            )}
            <SuggestionField
              label="Esercente o beneficiario"
              options={[...new Set(data.moves.flatMap((m) => (m.merchant ? [m.merchant] : [])))]}
              value={draft.merchant ?? ''}
              placeholder={rule?.merchant ?? 'Facoltativo'}
              onChange={(merchant) => patch({ merchant })}
            />
          </>
        )}
        {!simple && (
          <div className="fin-wide fin-stack">
            {parts.map((p, i) => (
              <div key={i} className="fin-splits">
                <SuggestionField
                  label={'Categoria ' + (i + 1)}
                  required
                  options={categories}
                  value={p.category}
                  onChange={(category) => setParts(parts.map((s, j) => (j === i ? { ...s, category } : s)))}
                />
                <label>
                  Quota (€)
                  <CashInput
                    value={p.value}
                    set={(v) => setParts(parts.map((s, j) => (j === i ? { ...s, value: v } : s)))}
                  />
                </label>
                <button
                  type="button"
                  className="icon"
                  aria-label="Rimuovi quota"
                  onClick={() => setParts(parts.filter((_, j) => j !== i))}
                >
                  <Trash2 size={16} />
                </button>
                {kind === 'expense' && !!data.assets.length && (
                  <label className="fin-wide">
                    Destinazione della quota
                    <select
                      value={p.asset ?? ''}
                      onChange={(e) =>
                        setParts(
                          parts.map((s, j) => (j === i ? { ...s, asset: e.target.value || undefined } : s)),
                        )
                      }
                    >
                      <option value="">Spesa</option>
                      {data.assets.map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.debt ? 'Riduci il debito' : 'Incrementa il valore'} · {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            ))}
            <div className="fin-between">
              <button
                type="button"
                onClick={() =>
                  setParts(
                    split
                      ? [...parts, { category: '', value: '' }]
                      : [
                          { category: draft.category || rule?.category || '', value: '' },
                          { category: '', value: '' },
                        ],
                  )
                }
              >
                <Plus size={15} />
                {split ? 'Altra quota' : 'Dividi tra categorie'}
              </button>
              {split && (
                <span className={'amount ' + (delta ? 'negative' : 'positive')}>
                  Da assegnare {money(delta || 0)}
                </span>
              )}
            </div>
          </div>
        )}
        {move?.frequency && scope !== 'one' && (
          <div className="fin-wide fin-preview">
            <strong>Anteprima ricorrenza</strong>
            <div className="amount">
              {money(Math.abs(move.value))} →{' '}
              {Number.isFinite(cents(value)) ? money(Math.abs(cents(value))) : '—'} · {rhythm(draft)}
            </div>
            <div>
              Prime date{draft.paused ? ' alla ripresa' : ''} ·{' '}
              {impacts.length ? impacts.map(pretty).join(' · ') : 'nessuna'}
            </div>
            <small>
              {scope === 'series'
                ? 'La correzione interessa tutto il periodo della serie.'
                : 'Le occorrenze precedenti al ' + pretty(date) + ' restano invariate.'}
            </small>
          </div>
        )}
        {scope !== 'one' && (
          <details className="fin-wide fin-extras" open={!!init.frequency}>
            <summary>
              Ricorrenza <small>{frequency ? (custom ? 'Personalizzata' : rhythm(draft)) : 'Una volta'}</small>
            </summary>
            <div className="fin-fields">
            <label>
              Frequenza
              <select
                value={custom ? 'custom' : frequency ? frequency + '-' + (draft.interval ?? 1) : ''}
                onChange={(e) => {
                  setCustom(e.target.value === 'custom')
                  if (e.target.value === 'custom')
                    patch({ frequency: frequency ?? 'monthly', interval: draft.interval ?? 1 })
                  else {
                    const [unit, n] = e.target.value.split('-')
                    patch({ frequency: (unit as Frequency) || undefined, interval: Number(n) || 1 })
                  }
                }}
              >
                {Object.entries(presets).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {frequency && (
              <label>
                Data finale (facoltativa)
                <input
                  type="date"
                  min={draft.start}
                  value={draft.end ?? ''}
                  onChange={(e) => patch({ end: e.target.value })}
                />
              </label>
            )}
            {custom && (
              <>
                <label>
                  Ogni
                  <PrivateInput
                    type="number"
                    required
                    min={1}
                    max={365}
                    value={draft.interval || ''}
                    onChange={(e) => patch({ interval: +e.target.value })}
                  />
                </label>
                <label>
                  Unità
                  <select
                    value={frequency}
                    onChange={(e) => patch({ frequency: e.target.value as Frequency })}
                  >
                    {Object.entries(periods).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            </div>
          </details>
        )}
        <details className="fin-wide fin-extras" ref={timing} open={openTiming}>
          <summary>
            Contabilizzazione e date <small>{timingSummary}</small>
          </summary>
          <div className="fin-fields">
        {kind === 'income' && (
          <div className="fin-wide row">
            <label className="fin-check">
              <input
                type="checkbox"
                checked={!!draft.nextBudgetMonth}
                onChange={(e) => patch({ nextBudgetMonth: e.target.checked })}
              />
              Usa per il budget del mese successivo
            </label>
            <HelpTip label="Mese di budget">
              Lo stipendio del 27 dicembre entra nel budget di gennaio. Saldo e report restano a dicembre. Per
              le ricorrenze la scelta vale a ogni scadenza.
            </HelpTip>
          </div>
        )}
        {card && kind === 'expense' && (original?.stamp || original?.changes?.some((t) => t.stamp)) && (
          <label className="fin-check">
            <input
              type="checkbox"
              checked={isStatementDuty(draft)}
              onChange={(e) => patch({ statementDuty: e.target.checked })}
            />
            Bollo già addebitato per questo estratto conto
          </label>
        )}
        <label>
          {recurring ? 'Stato a ogni scadenza' : 'Stato'}
          <select
            disabled={!!draft.yieldKey}
            value={settled ? 'confirmed' : status}
            onChange={(e) => {
              const choice = e.target.value as Move['status']
              const updated = changeState(current, draft.start, choice, today())
              if (choice === 'pending' && (settled || (move && status === 'confirmed')))
                updated.posting = { ...updated.posting, days: undefined }
              else if (choice === 'pending' && defaults.days !== undefined)
                updated.posting = { ...updated.posting, days: defaults.days, weekdays: defaults.weekdays }
              patch({ status: choice, posting: updated.posting })
            }}
          >
            {Object.entries(statusNames).map(([v, n]) => (
              <option key={v} value={v}>
                {recurring && v === 'planned' ? 'Previsto · attendi conferma' : n}
              </option>
            ))}
          </select>
        </label>
        {status === 'pending' && !settled && (
          <Timing item={current} rule={defaults} change={(posting) => patch({ posting })} />
        )}
        {settled && (
          <small>
            Contabilizzato automaticamente il {pretty(due!)}. Se torni in attesa, il timer si ferma.
          </small>
        )}
        {status === 'confirmed' && !recurring && !draft.yieldKey && !draft.investId && (
          <label>
            Data contabile (facoltativa)
            <input
              type="date"
              min={draft.start}
              max={draft.start > today() ? draft.start : today()}
              value={posting.date ?? ''}
              onChange={(e) =>
                patch({ posting: { ...posting, date: e.target.value || undefined, origin: 'manual' } })
              }
            />
            <small>Se vuota coincide con la data dell’operazione.</small>
          </label>
        )}
        {transfer && !recurring && (
          <label>
            Data accredito (facoltativa)
            <input
              type="date"
              min={due ?? draft.start}
              value={posting.arrival ?? ''}
              onChange={(e) => patch({ posting: { ...posting, arrival: e.target.value || undefined } })}
            />
            <small>Se successiva all’addebito, il denaro resta in transito fino all’arrivo.</small>
          </label>
        )}
        {card && (
          <small>Estratto in base alla data di {posting.byBooking ? 'contabilizzazione' : 'acquisto'}.</small>
        )}
        {!card && !frequency && (
          <label>
            Data valuta (facoltativa)
            <input
              type="date"
              min={sources.find((a) => a.id === draft.account)?.start}
              value={draft.valueDate ?? ''}
              onChange={(e) => patch({ valueDate: e.target.value || undefined })}
            />
          </label>
        )}
        <label className="fin-check">
          <input
            type="checkbox"
            checked={!!draft.estimated}
            onChange={(e) => patch({ estimated: e.target.checked })}
          />
          Importo stimato
        </label>
          </div>
        </details>
        <details
          className="fin-wide fin-extras"
          ref={details}
          open={Boolean(init.tags?.length || init.notes || linked?.length)}
        >
          <summary>
            Dettagli {detailSummary && <small className={fund ? 'amount' : undefined}>{detailSummary}</small>}
          </summary>
          <div className="fin-fields">
            {kind === 'expense' && (
              <label>
                Tipo di spesa
                <select
                  value={draft.cost ?? 'variable'}
                  onChange={(e) => patch({ cost: e.target.value as Move['cost'] })}
                >
                  {Object.entries(costNames).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
        {funds.length > 0 && (
          <label>
            Usa un fondo virtuale
            <select
              className="amount"
              value={fund?.id ?? ''}
              onChange={(e) => {
                chooseFund(e.target.value)
                setPortion('')
              }}
            >
              <option value="">Nessun fondo</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {money(fundAt(f, draft.start))}
                </option>
              ))}
            </select>
          </label>
        )}
        {fund && (
          <label>
            Quota coperta (€)
            <PrivateInput
              className="amount"
              inputMode="decimal"
              value={portion}
              onChange={(e) => setPortion(e.target.value)}
              placeholder={
                cents(value) > 0 ? euro(Math.min(cents(value), fundAt(fund, draft.start))) : 'Automatica'
              }
            />
            <small>Se vuoto uso il minore tra spesa e fondo disponibile.</small>
          </label>
        )}
        {!!linked?.length && (
          <p className="fin-wide">
            Fondi collegati · {linked.map((f) => f.name).join(', ')}. Modifica le quote da Fondi virtuali.
          </p>
        )}
            <label className="fin-wide">
              Tag separati da virgole
              <input value={tags} onChange={(e) => setTags(e.target.value)} />
            </label>
            <label className="fin-wide">
              Note
              <textarea
                rows={2}
                value={draft.notes ?? ''}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </label>
          </div>
        </details>
      </div>
      <DraftActions error={error}>
        {move ? (
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            {scope === 'one' ? 'Salta' : 'Elimina'}
          </button>
        ) : (
          <button type="button" onClick={onClose}>
            Annulla
          </button>
        )}
        <button className="primary" disabled={busy || blocked}>
          Salva movimento
        </button>
      </DraftActions>
    </form>
  )
}
