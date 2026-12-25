import { useState, useMemo, type FormEvent, type ReactNode } from 'react'
import { CalendarDays, LockKeyhole, Plus, Trash2, Pencil } from 'lucide-react'
import type { Data, Props, Account } from './types'
import { money, today, onDay, shift, uid } from './model'
import { offsetDays } from './analytics'
import { Modal, Chart } from './ui'
import type { RateBase, Rate, Lock, Duty, Exit } from './yieldTypes'
import { exitQuote, project } from './yields'
import { validateYields } from './yieldSchema'
import './terms.css'

type Close = { close: () => void }
const date = (s: string) => s.split('-').reverse().join('/')
const pct = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 6 }) + '%'
const amount = (n: number) => <span className="amount">{money(n)}</span>
const plusMonths = (start: string, n: number) =>
  start ? onDay(shift(start.slice(0, 7), n), +start.slice(-2)) : ''

function Fields({ children }: { children: ReactNode }) {
  return <div className="grid2">{children}</div>
}

function Submit({ label, close, busy, error }: Close & { label: string; busy: boolean; error: string }) {
  return (
    <div className="cf-actions">
      {error && (
        <div role="alert" className="negative">
          {error}
        </div>
      )}
      <div className="between">
        <button type="button" onClick={close}>
          Annulla
        </button>
        <button className="primary" type="submit" disabled={busy}>
          {label}
        </button>
      </div>
    </div>
  )
}

function useCommit(save: Props['save'], close: () => void) {
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const commit = async (data: Data) => {
    if (busy) return
    wait(true)
    try {
      validateYields(data)
      if (await save(data)) close()
      else warn('Salvataggio non riuscito. Controlla gli importi e le date.')
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Salvataggio non riuscito.')
    } finally {
      wait(false)
    }
  }
  return { commit, warn, submit: { close, busy, error } }
}

function Accounts({
  accounts,
  initial,
  label,
  optional = false,
  onChange,
}: {
  accounts: Account[]
  initial?: string
  label: string
  optional?: boolean
  onChange: (id: string) => void
}) {
  return (
    <label>
      {label}
      <select required={!optional} value={initial ?? ''} onChange={(e) => onChange(e.target.value)}>
        {optional && <option value="">Stesso conto</option>}
        {accounts
          .filter((a) => a.kind !== 'cash' && (!a.archived || a.id === initial))
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
      </select>
    </label>
  )
}

type Item = Rate | Lock | Duty
const isLock = (item: Item): item is Lock => 'release' in item
const isDuty = (item: Item): item is Duty => 'kind' in item
const cycle = (n: number) =>
  ({ 0: 'A scadenza', 1: 'Mensile', 3: 'Trimestrale', 6: 'Semestrale', 12: 'Annuale', [-1]: 'Anticipata' })[
    n
  ] ?? 'Ogni ' + n + ' mesi'
const releaseNames = { none: 'Non svincolabile', partial: 'Anche parziale', full: 'Solo totale' }
const pendingNames = { keep: 'Conservati', lose: 'Persi', reprice: 'Ricalcolati al tasso di svincolo' }
const remaining = (item: Lock) => item.value - (item.exits ?? []).reduce((s, e) => s + e.value, 0)
const firstDate = (account: Account) => (account.start > today() ? account.start : today())
const presets = {
  fixed: { kind: 'fixed', base: 'average', value: 3420, threshold: 500000 },
  percent: { kind: 'percent', base: 'closing', value: 0.2, threshold: 0 },
  bank: { kind: 'bank', base: 'closing', value: 0, threshold: 0 },
} as const

function newItem(kind: 'rates' | 'locks' | 'duties', account: Account): Item {
  const start = firstDate(account)
  const base: RateBase = {
    id: uid(),
    account: account.id,
    start,
    rate: 0,
    tax: 26,
    basis: 365,
    interval: 3,
    compound: true,
  }
  if (kind === 'rates') return base
  if (kind === 'duties')
    return {
      id: base.id,
      account: account.id,
      start,
      interval: 12,
      ...(account.kind === 'deposit' ? presets.percent : presets.fixed),
    }
  return {
    ...base,
    interval: 0,
    compound: false,
    name: '',
    value: 0,
    end: plusMonths(start, 12),
    paid: 'keep',
    pending: 'lose',
    release: 'none',
    notice: 0,
  }
}

function Num({
  label,
  value,
  set,
  unit = '%',
  optional = false,
  min = 0,
  max,
}: {
  label: string
  value?: number
  set: (n: number) => void
  unit?: '€' | '%' | ''
  optional?: boolean
  min?: number
  max?: number
}) {
  const factor = unit === '€' ? 100 : 1
  const step = unit === '€' ? 0.01 : unit === '%' ? 0.000001 : 1
  return (
    <label>
      {label}
      {unit ? ' (' + unit + ')' : ''}
      <input
        className={unit === '€' ? 'amount' : ''}
        type="number"
        inputMode={unit ? 'decimal' : 'numeric'}
        min={min}
        max={max ?? (unit === '%' ? 100 : 1e11)}
        step={step}
        required={!optional}
        value={value === undefined || !Number.isFinite(value) ? '' : value / factor}
        onChange={(e) => {
          const n = e.currentTarget.valueAsNumber
          set(factor === 100 ? Math.round(n * 100) : n)
        }}
      />
    </label>
  )
}

function InterestFields({
  item,
  accounts,
  patch,
}: {
  item: Rate | Lock
  accounts: Account[]
  patch: (s: Partial<RateBase>) => void
}) {
  const lock = isLock(item)
  return (
    <>
      <Fields>
        <Num label="Tasso annuo lordo" value={item.rate} set={(rate) => patch({ rate })} />
        <Num label="Ritenuta" value={item.tax} set={(tax) => patch({ tax })} />
        <label>
          Base annua
          <select
            value={item.basis}
            onChange={(e) =>
              patch({ basis: e.target.value === 'actual' ? 'actual' : +e.target.value === 360 ? 360 : 365 })
            }
          >
            <option value="365">ACT/365</option>
            <option value="actual">ACT/ACT · 365 o 366</option>
            <option value="360">ACT/360</option>
          </select>
        </label>
        <Accounts
          label="Accredito interessi"
          optional
          accounts={accounts}
          initial={item.payout === item.account ? '' : item.payout}
          onChange={(id) =>
            patch({
              payout: id === item.account ? undefined : id || undefined,
              ...(id && id !== item.account ? { compound: false } : {}),
            })
          }
        />
      </Fields>
      {(!lock || item.interval > 0) && !item.payout && (
        <label className="cf-check">
          <input
            type="checkbox"
            checked={!!item.compound}
            onChange={(e) => patch({ compound: e.target.checked })}
          />
          {lock
            ? 'Aggiungi gli interessi netti al capitale vincolato'
            : 'Remunera anche gli interessi netti accreditati'}
        </label>
      )}
      <small>
        La ritenuta proposta è una stima modificabile. Controlla il contratto e il regime fiscale applicato
        dalla banca.
      </small>
    </>
  )
}

function RateFields({ item, patch }: { item: Rate; patch: (s: Partial<Rate>) => void }) {
  const tiers = item.tiers ?? []
  function change(index: number, edit: { from?: number; rate?: number }) {
    patch({ tiers: tiers.map((t, i) => (i === index ? { ...t, ...edit } : t)) })
  }
  return (
    <details className="cf-details" open={Boolean(item.min || item.max || tiers.length)}>
      <summary>Soglie e scaglioni</summary>
      <div className="stack">
        <Fields>
          <Num
            label="Minimo per maturare interessi"
            unit="€"
            value={item.min}
            optional
            set={(n) => patch({ min: Number.isNaN(n) ? undefined : n })}
          />
          <Num
            label="Massimo remunerato"
            unit="€"
            min={0.01}
            value={item.max}
            optional
            set={(n) => patch({ max: Number.isNaN(n) ? undefined : n })}
          />
        </Fields>
        <small>Lascia vuoti i limiti inutilizzati. Il tasso di base vale fino al primo scaglione.</small>
        {tiers.length > 0 && (
          <label>
            Metodo di calcolo
            <select
              value={item.mode ?? 'progressive'}
              onChange={(e) => patch({ mode: e.target.value as Rate['mode'] })}
            >
              <option value="progressive">Progressivo · un tasso per fascia</option>
              <option value="threshold">A soglia · un tasso sull’intera somma</option>
            </select>
          </label>
        )}
        {tiers.map((t, i) => (
          <div className="cf-tier" key={i}>
            <Num label="Da" unit="€" min={0.01} value={t.from} set={(from) => change(i, { from })} />
            <Num label="Tasso" value={t.rate} set={(rate) => change(i, { rate })} />
            <button
              type="button"
              className="icon danger"
              onClick={() => patch({ tiers: tiers.filter((_, idx) => idx !== i) })}
              aria-label={'Rimuovi scaglione ' + (i + 1)}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            patch({ tiers: [...tiers, { from: (tiers.at(-1)?.from || 0) + 1000000, rate: item.rate }] })
          }
        >
          <Plus />
          Aggiungi scaglione
        </button>
      </div>
    </details>
  )
}

function DutyFields({ item, patch }: { item: Duty; patch: (d: Partial<Duty>) => void }) {
  return (
    <>
      <label>
        Profilo di bollo
        <select value={item.kind} onChange={(e) => patch(presets[e.target.value as Duty['kind']])}>
          <option value="fixed">Fisso · es. conto corrente</option>
          <option value="percent">Proporzionale · es. deposito</option>
          <option value="bank">A carico della banca</option>
        </select>
      </label>
      <p className="cf-note">
        Stima per singolo conto. Verifica le condizioni applicate dalla banca, in particolare se hai più
        rapporti presso lo stesso istituto.
      </p>
      {item.kind !== 'bank' && (
        <>
          <Fields>
            <Num
              label="Bollo annuo"
              unit={item.kind === 'fixed' ? '€' : '%'}
              value={item.value}
              set={(value) => patch({ value })}
            />
            <Num
              label="Soglia di giacenza media"
              optional
              unit="€"
              value={item.threshold}
              set={(n) => patch({ threshold: Number.isNaN(n) ? undefined : n })}
            />
          </Fields>
          {item.kind === 'percent' && (
            <label>
              Base del bollo
              <select value={item.base} onChange={(e) => patch({ base: e.target.value as Duty['base'] })}>
                <option value="average">Giacenza media</option>
                <option value="closing">Saldo di chiusura</option>
              </select>
            </label>
          )}
          <small>
            Il bollo viene stimato in proporzione alla durata del periodo. Si applica oltre la soglia
            impostata.
          </small>
        </>
      )}
      <Num
        label="Commissioni per periodo"
        optional
        unit="€"
        value={item.fee}
        set={(n) => patch({ fee: Number.isNaN(n) ? undefined : n })}
      />
    </>
  )
}

function LockFields({
  item,
  patch,
  accounts,
}: {
  item: Lock
  patch: (s: Partial<Lock>) => void
  accounts: Account[]
}) {
  return (
    <>
      <details className="cf-details" open={item.release !== 'none'}>
        <summary>Svincolo anticipato</summary>
        <div className="stack">
          {!!item.exits?.length && (
            <small>La modalità è bloccata perché hai già registrato uno svincolo.</small>
          )}
          <label>
            Modalità
            <select
              disabled={!!item.exits?.length}
              value={item.release}
              onChange={(e) => patch({ release: e.target.value as Lock['release'] })}
            >
              {Object.entries(releaseNames).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {item.release !== 'none' && (
            <>
              <Fields>
                <Num
                  label="Preavviso in giorni"
                  unit=""
                  max={3650}
                  value={item.notice}
                  set={(notice) => patch({ notice })}
                />
                {item.release === 'partial' && (
                  <Num
                    label="Residuo minimo"
                    optional
                    unit="€"
                    value={item.residual}
                    set={(n) => patch({ residual: Number.isNaN(n) ? undefined : n })}
                  />
                )}
                <Num
                  label="Penale fissa"
                  optional
                  unit="€"
                  value={item.fixed}
                  set={(n) => patch({ fixed: Number.isNaN(n) ? undefined : n })}
                />
                <Num
                  label="Penale sul capitale"
                  optional
                  value={item.percent}
                  set={(n) => patch({ percent: Number.isNaN(n) ? undefined : n })}
                />
              </Fields>
              <label>
                Interessi già liquidati
                <select value={item.paid} onChange={(e) => patch({ paid: e.target.value as Lock['paid'] })}>
                  <option value="keep">Conservati</option>
                  <option value="recover">Recuperati dalla banca</option>
                </select>
              </label>
              <label>
                Interessi del periodo in corso
                <select
                  value={item.pending}
                  onChange={(e) => patch({ pending: e.target.value as Lock['pending'] })}
                >
                  {Object.entries(pendingNames).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              {item.pending === 'reprice' && (
                <Num
                  label="Tasso di svincolo"
                  value={item.earlyRate}
                  set={(earlyRate) => patch({ earlyRate })}
                />
              )}
            </>
          )}
        </div>
      </details>
      <details className="cf-details" open={!!item.renew || !!item.destination}>
        <summary>Capitale a scadenza e rinnovo</summary>
        <div className="stack">
          <Accounts
            accounts={accounts}
            optional
            label="Destinazione del capitale"
            initial={item.destination === item.account ? '' : item.destination}
            onChange={(id) => patch({ destination: id === item.account ? undefined : id || undefined })}
          />
          <label className="cf-check">
            <input
              type="checkbox"
              checked={!!item.renew}
              onChange={(e) => patch({ renew: e.target.checked, renewUntil: undefined })}
            />
            Simula il rinnovo automatico alle stesse condizioni
          </label>
          {item.renew && (
            <>
              <label>
                Ultima data di rinnovo (facoltativa)
                <input
                  type="date"
                  min={item.end}
                  value={item.renewUntil ?? ''}
                  onChange={(e) => patch({ renewUntil: e.target.value || undefined })}
                />
              </label>
              <small>
                Ogni rinnovo dura lo stesso numero di giorni. Per gestire condizioni diverse o svincoli dopo
                il rinnovo, chiudi la simulazione e crea un nuovo vincolo.
              </small>
            </>
          )}
        </div>
      </details>
    </>
  )
}

function update(data: Data, item: Item, remove = false): Data {
  if (isLock(item))
    return {
      ...data,
      locks: [...(data.locks ?? []).filter((l) => l.id !== item.id), ...(remove ? [] : [item])],
    }
  if (isDuty(item))
    return {
      ...data,
      duties: [...(data.duties ?? []).filter((d) => d.id !== item.id), ...(remove ? [] : [item])],
    }
  return {
    ...data,
    rates: [...(data.rates ?? []).filter((r) => r.id !== item.id), ...(remove ? [] : [item])],
  }
}

function editorError(data: Data, item: Item) {
  if (isLock(item)) {
    if (!item.name.trim()) return 'Inserisci un nome per il vincolo.'
    if (remaining(item) < 0) return 'Il capitale non può essere inferiore agli svincoli già registrati.'
    if (
      item.exits?.some(
        (e) =>
          e.date < item.start ||
          offsetDays(e.date, item.notice) <= item.start ||
          offsetDays(e.date, item.notice) >= item.end,
      )
    )
      return 'Una richiesta di svincolo cadrebbe fuori dal periodo contrattuale.'
    if ((item.residual ?? 0) > item.value) return 'Il residuo minimo supera il capitale.'
  } else {
    const terms = isDuty(item) ? data.duties : data.rates
    if (terms?.some((x) => x.account === item.account && x.id !== item.id && x.start === item.start))
      return 'Esiste già una condizione con questa decorrenza. Modificala o scegli un altro giorno.'
    if (!isDuty(item)) {
      if (item.max != null && item.max < (item.min ?? 0))
        return 'Il massimo remunerato deve essere almeno pari alla soglia minima.'
      if (item.tiers?.some((t, i, tiers) => i > 0 && t.from <= tiers[i - 1].from))
        return 'Indica gli scaglioni in ordine crescente, senza duplicati.'
    }
  }
  return ''
}

function availableAtStart(data: Data, item: Lock) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.start) || item.start < '1900' || item.start >= '2200') return
  const pool = update(data, item, true)
  const point = project(pool, item.start, item.start <= today()).days.find(
    (d) => d.date === item.start && d.account === item.account,
  )
  return point?.free
}

function Editor({ initial, data, save, close }: Props & Close & { initial: Item }) {
  const [item, setItem] = useState(initial)
  const { commit, warn, submit } = useCommit(save, close)
  const patch = (changes: Partial<Rate & Lock & Duty>) => setItem({ ...item, ...changes } as Item)
  const lock = isLock(item),
    duty = isDuty(item)
  const editing = [...(data.rates ?? []), ...(data.locks ?? []), ...(data.duties ?? [])].some(
    (i) => i.id === item.id,
  )
  const account = data.accounts.find((a) => a.id === item.account)!
  const title = lock ? 'vincolo' : duty ? 'profilo di bollo' : 'tasso'
  const free = useMemo(
    () => (lock ? availableAtStart(data, item) : undefined),
    [data, lock, item.id, item.start, item.account],
  )
  function submitForm(e: FormEvent) {
    e.preventDefault()
    const problem = editorError(data, item)
    if (problem) return warn(problem)
    if (free !== undefined && isLock(item) && item.value > free)
      return warn('Capitale superiore alla stima disponibile il giorno di decorrenza.')
    if (
      editing &&
      initial.start <= today() &&
      !confirm('Questa modifica ricalcola anche i periodi passati. Continuare?')
    )
      return
    void commit(update(data, item))
  }
  return (
    <Modal title={(editing ? 'Modifica ' : 'Nuovo ') + title} onClose={close}>
      <form
        className="cf-terms stack"
        onSubmit={submitForm}
        onInvalid={(e) => {
          const target = e.target as HTMLElement
          const details = target.closest('details')
          if (details) details.open = true
        }}
      >
        <Accounts
          label="Conto"
          accounts={data.accounts}
          initial={item.account}
          onChange={(id) => {
            const a = data.accounts.find((a) => a.id === id)!
            patch({ account: id, start: a.start > item.start ? a.start : item.start })
          }}
        />
        {lock && (
          <>
            <Fields>
              <label>
                Nome del vincolo
                <input
                  required
                  value={item.name}
                  maxLength={100}
                  placeholder="Es. Deposito 12 mesi"
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <Num
                label="Capitale"
                unit="€"
                value={item.value}
                min={0.01}
                set={(value) => patch({ value })}
              />
            </Fields>
            {free !== undefined && (
              <p className="cf-note">
                Liquidità libera prevista il {date(item.start)} prima del vincolo{' '}
                <strong>{amount(free)}</strong>
              </p>
            )}
            <label>
              Data di sottoscrizione (facoltativa)
              <input
                type="date"
                max={item.start}
                value={item.signed ?? ''}
                onChange={(e) => patch({ signed: e.target.value || undefined })}
              />
            </label>
          </>
        )}
        <Fields>
          <label>
            Decorrenza
            <input
              type="date"
              required
              min={account.start}
              max="2199-12-30"
              value={item.start}
              onChange={(e) => patch({ start: e.target.value })}
            />
          </label>
          <label>
            {lock ? 'Scadenza' : 'Ultimo giorno (facoltativo)'}
            <input
              type="date"
              required={lock}
              min={lock && item.start ? offsetDays(item.start, 1) : item.start}
              max="2199-12-31"
              value={item.end ?? ''}
              onChange={(e) => patch({ end: e.target.value || undefined })}
            />
          </label>
        </Fields>
        {lock ? (
          <>
            <div className="row">
              <small>{item.start ? 'Durata' : 'Inserisci la decorrenza per scegliere una durata.'}</small>
              {[3, 6, 12, 24, 36].map((n) => (
                <button
                  type="button"
                  disabled={!item.start}
                  key={n}
                  onClick={() => patch({ end: plusMonths(item.start, n) })}
                >
                  {n} mesi
                </button>
              ))}
            </div>
            <small>Gli interessi maturano dalla decorrenza fino al giorno prima della scadenza.</small>
          </>
        ) : (
          <small>
            La nuova decorrenza sostituisce le condizioni precedenti anche dopo la sua scadenza. Registra un
            altro periodo per il tasso o il profilo successivo.
          </small>
        )}
        <label>
          {duty ? 'Periodicità degli addebiti' : 'Liquidazione interessi'}
          <select
            value={item.interval}
            onChange={(e) => {
              const interval = +e.target.value
              patch({ interval, ...(lock && interval <= 0 ? { compound: false } : {}) })
            }}
          >
            {[...(lock ? [0, -1] : []), 1, 3, 6, 12, 2, 4, 5, 7, 8, 9, 10, 11].map((n) => (
              <option key={n} value={n}>
                {cycle(n)}
              </option>
            ))}
          </select>
        </label>
        {duty ? (
          <DutyFields item={item} patch={patch} />
        ) : (
          <>
            <InterestFields item={item} accounts={data.accounts} patch={patch} />
            {lock ? (
              <LockFields item={item} patch={patch} accounts={data.accounts} />
            ) : (
              <RateFields item={item} patch={patch} />
            )}
            <label>
              Note contrattuali
              <textarea
                maxLength={1000}
                rows={2}
                value={item.notes ?? ''}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </label>
          </>
        )}
        <Submit label={'Salva ' + (duty ? 'profilo' : title)} {...submit} />
      </form>
    </Modal>
  )
}

function EarlyExit({ lock, data, save, close }: Props & Close & { lock: Lock }) {
  const { commit, submit } = useCommit(save, close)
  const max = remaining(lock)
  const last = offsetDays(lock.end, -1 - lock.notice)
  const first = lock.notice ? lock.start : offsetDays(lock.start, 1)
  const [exit, setExit] = useState<Exit>({
    date: today() < first ? first : today() > last ? last : today(),
    value: max,
  })
  const residue = max - exit.value
  const error = lock.exits?.some((e) => e.date === exit.date)
    ? 'Esiste già una richiesta in questa data.'
    : !exit.date || exit.date < first || exit.date > last
      ? 'Il preavviso deve terminare prima della scadenza.'
      : !exit.value || exit.value > max || exit.value < 0
        ? 'Controlla il capitale da svincolare.'
        : residue > 0 && residue < (lock.residual ?? 0)
          ? 'Il capitale residuo è inferiore al minimo contrattuale.'
          : ''
  const quote = error ? undefined : exitQuote(lock, exit)
  const options = quote
    ? [exit.date, plusMonths(exit.date, 1), plusMonths(exit.date, 3), last]
        .filter((d, i, all) => d <= last && all.indexOf(d) === i && !lock.exits?.some((e) => e.date === d))
        .map((d) => ({ date: d, net: exitQuote(lock, { ...exit, date: d }).net }))
    : []
  function apply(e: FormEvent) {
    e.preventDefault()
    if (
      !quote ||
      !confirm('Registrare lo svincolo su Cashflow? Dovrai richiederlo separatamente alla banca.')
    )
      return
    const exits = [...(lock.exits ?? []), exit].sort((a, b) => a.date.localeCompare(b.date))
    void commit(update(data, { ...lock, exits }))
  }
  return (
    <Modal title={'Simula svincolo · ' + lock.name} onClose={close}>
      <form className="cf-terms stack" onSubmit={apply}>
        <div className="between">
          Capitale disponibile per la richiesta <b>{amount(max)}</b>
        </div>
        <Fields>
          <label>
            Data della richiesta
            <input
              type="date"
              required
              min={first}
              max={last}
              value={exit.date}
              onChange={(e) => setExit({ ...exit, date: e.target.value })}
            />
          </label>
          {lock.release === 'partial' ? (
            <Num
              label="Capitale da svincolare"
              unit="€"
              min={0.01}
              max={max / 100}
              value={exit.value}
              set={(value) => setExit({ ...exit, value })}
            />
          ) : (
            <p>È consentito solo lo svincolo totale.</p>
          )}
        </Fields>
        <small>
          Preavviso di {lock.notice} giorni. Ultima richiesta il {date(last)}.{' '}
          {lock.residual ? <>Residuo minimo {amount(lock.residual)}.</> : null}
        </small>
        {quote && (
          <>
            <div className="cf-note">
              Capitale disponibile dal <strong>{date(quote.date)}</strong>. Capitale residuo{' '}
              <b>{amount(residue)}</b>.
            </div>
            <h3>Confronto sulla somma da svincolare</h3>
            <div className="between">Interessi lordi complessivi {amount(quote.gross)}</div>
            <div className="between">Recupero netto della banca {amount(-quote.recovery || 0)}</div>
            <div className="between">Penali {amount(-quote.penalty || 0)}</div>
            <div className="between cf-line">
              Rendimento netto con lo svincolo <b>{amount(quote.net)}</b>
            </div>
            <div className="between">
              Netto mantenendo il vincolo <b>{amount(quote.fullNet)}</b>
            </div>
            <div className="between cf-note">
              Differenza di rendimento <b>{amount(quote.net - quote.fullNet)}</b>
            </div>
            <small>
              Stime cumulative sulla quota selezionata, inclusi gli interessi già liquidati. Il capitale
              liberato rimane parte del patrimonio.
            </small>
            {options.length > 1 && (
              <>
                <h3>Rendimento netto per data di richiesta</h3>
                <Chart
                  height={180}
                  option={{
                    grid: { left: 8, right: 8, top: 15, bottom: 0, containLabel: true },
                    tooltip: { trigger: 'axis', valueFormatter: money },
                    xAxis: {
                      type: 'category',
                      data: options.map((o) => date(o.date)),
                      axisLabel: { hideOverlap: true },
                    },
                    yAxis: { type: 'value', axisLabel: { formatter: (n: number) => money(n) } },
                    series: [
                      {
                        name: 'Netto',
                        type: 'bar',
                        barMaxWidth: 32,
                        itemStyle: { borderRadius: 4 },
                        data: options.map((o) => o.net),
                      },
                    ],
                  }}
                />
              </>
            )}
          </>
        )}
        <Submit
          label="Registra svincolo"
          {...submit}
          busy={submit.busy || !!error}
          error={error || submit.error}
        />
      </form>
    </Modal>
  )
}

function History({
  terms,
  edit,
  remove,
}: {
  terms: (Duty | Rate)[]
  edit: (x: Item) => void
  remove: (x: Item) => void
}) {
  const sorted = [...terms].sort((a, b) => b.start.localeCompare(a.start))
  const now = today()
  return (
    <div className="stack">
      {sorted.map((term, i) => {
        const next = sorted[i - 1]
        const end = next && (!term.end || next.start <= term.end) ? offsetDays(next.start, -1) : term.end
        const status = term.start > now ? 'In programma' : end && end < now ? 'Concluso' : 'In vigore'
        const duty = isDuty(term)
        return (
          <div className="cf-line" key={term.id}>
            <div className="between">
              <div>
                <div className="row">
                  <strong>
                    {duty
                      ? term.kind === 'bank'
                        ? 'A carico della banca'
                        : term.kind === 'percent'
                          ? pct(term.value)
                          : amount(term.value)
                      : pct(term.rate)}
                  </strong>
                  <small>
                    {duty ? 'annuo' : 'lordo annuo'} · {cycle(term.interval)}
                  </small>
                  <span className="badge">{status}</span>
                </div>
                <small>
                  Dal {date(term.start)}
                  {end ? ' al ' + date(end) : ''}
                </small>
              </div>
              <div className="row">
                <button
                  className="icon"
                  aria-label={'Modifica ' + (duty ? 'bollo' : 'tasso') + ' del ' + date(term.start)}
                  onClick={() => edit(term)}
                >
                  <Pencil />
                </button>
                <button
                  className="icon danger"
                  aria-label={'Elimina ' + (duty ? 'bollo' : 'tasso') + ' del ' + date(term.start)}
                  onClick={() => remove(term)}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            {duty ? (
              <small>
                {term.kind !== 'bank' && <>Soglia di giacenza media {amount(term.threshold ?? 0)} · </>}
                Commissioni {amount(term.fee ?? 0)} per periodo
              </small>
            ) : (
              <>
                <small>
                  Ritenuta {pct(term.tax)} · {term.basis === 'actual' ? 'ACT/ACT' : 'ACT/' + term.basis}
                  {term.min ? <> · Saldo minimo {amount(term.min)}</> : null}
                  {term.max ? <> · Fino a {amount(term.max)}</> : null}
                </small>
                {!!term.tiers?.length && (
                  <details>
                    <summary>
                      {term.mode === 'threshold' ? 'Tasso a soglia' : 'Scaglioni progressivi'}
                    </summary>
                    {term.tiers.map((t) => (
                      <div key={t.from} className="between">
                        <span>Da {amount(t.from)}</span>
                        <b>{pct(t.rate)}</b>
                      </div>
                    ))}
                  </details>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

function LockCard({
  item,
  data,
  save,
  edit,
  remove,
  withdraw,
}: Props & { item: Lock; edit: (x: Lock) => void; remove: (x: Lock) => void; withdraw: (x: Lock) => void }) {
  const now = today()
  const principal = remaining(item)
  const released = (item.exits ?? [])
    .filter((e) => offsetDays(e.date, item.notice) <= now)
    .reduce((s, e) => s + e.value, 0)
  // The renewal limit is the last permitted start, not a maturity date.
  const span = Date.parse(item.end) - Date.parse(item.start)
  const latestStart =
    Date.parse(item.start) + Math.floor((Date.parse(now) - Date.parse(item.start)) / span) * span
  const renewed =
    item.renew && now >= item.end && (!item.renewUntil || latestStart <= Date.parse(item.renewUntil))
  const status =
    now < item.start
      ? 'In programma'
      : released === item.value
        ? 'Svincolato'
        : renewed
          ? 'Rinnovo previsto'
          : now >= item.end
            ? 'Scaduto'
            : 'Attivo'
  const name = (id?: string) => data.accounts.find((a) => a.id === (id || item.account))?.name
  const canExit =
    item.release !== 'none' && principal > 0 && offsetDays(item.start, Math.max(1, item.notice)) < item.end
  return (
    <section className="panel cf-lock">
      <div className="between">
        <h2 className="row">
          <LockKeyhole />
          {item.name}
        </h2>
        <span className="badge">{status}</span>
      </div>
      <div>
        <small>{name(item.account)} · Capitale iniziale</small>
        <div className="cf-money amount">{money(item.value)}</div>
        <div className="row">
          <b className="positive">{pct(item.rate)} lordo annuo</b>{' '}
          <span className="muted">· {cycle(item.interval)}</span>
        </div>
      </div>
      <div className="between cf-line">
        <span className="row">
          <CalendarDays />
          {date(item.start)} – {date(item.end)}
        </span>
        {item.renew && <span className="badge">Rinnovo automatico</span>}
      </div>
      <div className="stack">
        <small>
          {releaseNames[item.release]}
          {item.release !== 'none' ? ' · ' + item.notice + ' giorni di preavviso' : ''}
        </small>
        <details>
          <summary>Condizioni e destinazione</summary>
          <p>
            Ritenuta {pct(item.tax)} · {item.basis === 'actual' ? 'ACT/ACT' : 'ACT/' + item.basis}
          </p>
          <p>
            {item.compound
              ? 'Interessi capitalizzati sul vincolo'
              : 'Accredito interessi su ' + name(item.payout)}
          </p>
          <p>Capitale a scadenza su {name(item.destination)}</p>
          {item.renewUntil && <p>Rinnovi entro il {date(item.renewUntil)}</p>}
          {item.release !== 'none' && (
            <>
              <p>
                Interessi liquidati {item.paid === 'keep' ? 'conservati' : 'recuperati dalla banca'}.
                Interessi in corso · {pendingNames[item.pending]}
                {item.pending === 'reprice' ? ' ' + pct(item.earlyRate ?? 0) : ''}.
              </p>
              <p>
                Penali {amount(item.fixed ?? 0)} + {pct(item.percent ?? 0)}
              </p>
            </>
          )}
          {item.notes && <p>{item.notes}</p>}
        </details>
        {item.exits?.map((e) => (
          <div key={e.date} className="between cf-line">
            <div>
              <b>Svincolo {amount(e.value)}</b>
              <br />
              <small>
                Richiesto il {date(e.date)} · Disponibile dal {date(offsetDays(e.date, item.notice))}
              </small>
            </div>
            <button
              className="icon danger"
              aria-label={'Elimina richiesta del ' + date(e.date)}
              onClick={() => {
                if (confirm('Rimuovere questa richiesta da Cashflow e ricalcolare il capitale?'))
                  void save(update(data, { ...item, exits: item.exits?.filter((x) => x.date !== e.date) }))
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <div className="between cf-line">
        {canExit && (
          <button onClick={() => withdraw(item)}>
            {now > offsetDays(item.end, -1 - item.notice) ? 'Registra svincolo passato' : 'Simula svincolo'}
          </button>
        )}
        <div className="row">
          <button aria-label={'Modifica ' + item.name} className="icon" onClick={() => edit(item)}>
            <Pencil />
          </button>
          <button aria-label={'Elimina ' + item.name} className="icon danger" onClick={() => remove(item)}>
            <Trash2 />
          </button>
        </div>
      </div>
    </section>
  )
}

export function Terms(props: Props) {
  const { data, page, save, go } = props
  const [editing, edit] = useState<Item>()
  const [exit, withdraw] = useState<Lock>()
  const locks = page === 'locks'
  const valid = data.accounts.filter((a) => a.kind !== 'cash' && !a.archived)
  const first = valid.find((a) => a.id === props.focusAccount) ?? valid[0]
  const remove = (item: Item) => {
    if (
      confirm(
        'Eliminare ' +
          (isLock(item)
            ? 'il vincolo e i relativi svincoli'
            : isDuty(item)
              ? 'il profilo di bollo'
              : 'il tasso') +
          '? Verranno ricalcolati anche i periodi passati.',
      )
    )
      void save(update(data, item, true))
  }
  return (
    <div className="cf-terms stack">
      <section className="panel between">
        <div>
          <h2>{locks ? 'Capitale vincolato' : 'Condizioni per conto'}</h2>
          <p>
            {!first
              ? 'Aggiungi o riattiva un conto corrente o un conto deposito per configurare tassi e vincoli.'
              : locks
                ? 'Le somme impegnate restano nel patrimonio. Puoi simulare uno svincolo prima di registrarlo.'
                : 'Configura il tasso sulla liquidità libera e il bollo sull’intero conto.'}
          </p>
        </div>
        <div className="row">
          {first ? (
            <button className="primary" onClick={() => edit(newItem(locks ? 'locks' : 'rates', first))}>
              <Plus />
              {locks ? 'Nuovo vincolo' : 'Nuovo tasso'}
            </button>
          ) : (
            <button className="primary" onClick={() => go('accounts')}>
              Aggiungi un conto
            </button>
          )}
        </div>
      </section>
      {locks ? (
        <div className="grid2">
          {[...(data.locks ?? [])]
            .sort(
              (a, b) =>
                Number(b.account === props.focusAccount) - Number(a.account === props.focusAccount) ||
                a.end.localeCompare(b.end),
            )
            .map((item) => (
              <LockCard
                key={item.id}
                item={item}
                edit={edit}
                remove={remove}
                withdraw={withdraw}
                {...props}
              />
            ))}
        </div>
      ) : (
        [...data.accounts]
          .sort((a, b) => Number(b.id === props.focusAccount) - Number(a.id === props.focusAccount))
          .map((a) => {
            const rates = (data.rates ?? []).filter((t) => t.account === a.id)
            const duties = (data.duties ?? []).filter((t) => t.account === a.id)
            if ((a.archived || a.kind === 'cash') && !rates.length && !duties.length) return null
            return (
              <section key={a.id} className="panel stack">
                <div className="between">
                  <h2>{a.name}</h2>
                  <small>
                    {a.archived ? 'Archiviato' : a.kind === 'deposit' ? 'Conto deposito' : 'Conto corrente'}
                  </small>
                </div>
                <div className="grid2">
                  <div className="stack">
                    <div className="between">
                      <h3>Interessi sulla giacenza</h3>
                      {!a.archived && (
                        <button onClick={() => edit(newItem('rates', a))}>
                          <Plus />
                          Tasso
                        </button>
                      )}
                    </div>
                    {rates.length ? (
                      <History terms={rates} edit={edit} remove={remove} />
                    ) : (
                      <p>Nessun tasso impostato.</p>
                    )}
                  </div>
                  <div className="stack">
                    <div className="between">
                      <h3>Bollo e commissioni</h3>
                      {!a.archived && (
                        <button onClick={() => edit(newItem('duties', a))}>
                          <Plus />
                          Profilo di bollo
                        </button>
                      )}
                    </div>
                    {duties.length ? (
                      <History terms={duties} edit={edit} remove={remove} />
                    ) : (
                      <p>Nessun addebito impostato.</p>
                    )}
                  </div>
                </div>
              </section>
            )
          })
      )}
      {editing && <Editor {...props} initial={editing} close={() => edit(undefined)} />}
      {exit && <EarlyExit {...props} lock={exit} close={() => withdraw(undefined)} />}
    </div>
  )
}
