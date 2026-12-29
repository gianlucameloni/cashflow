import { FirstStamp } from './FirstStamp'
import { updateById } from './financeOps'
import { firstPeriod } from './duty'
import { StampDetails } from './StampDetails'
import { OrderControl, useListOrder } from './ListOrderControl'
import { DataTable, Pair, Pairs, useView, ViewToggle, type Column } from './DataTable'
import { accountOptions, accountSubtitle } from './accountOptions'
import { useContext, useState, useMemo, type FormEvent, type ReactNode } from 'react'
import { CalendarDays, LockKeyhole, Plus, Trash2, Pencil } from 'lucide-react'
import type { Data, Props, Account } from './types'
import { money, today, onDay, shift, uid } from './model'
import { offsetDays } from './analytics'
import { DraftActions, HelpTip, Modal, Chart, PrivateInput, ScreenContext } from './ui'
import type { RateBase, Rate, Lock, Duty, Exit } from './yieldTypes'
import {
  historical,
  remaining,
  renewedAt,
  exitQuote,
  project,
  monetary,
  lockAt,
  openingState,
  lockedToday,
  lockStatus,
  termAt,
} from './yields'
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
    <DraftActions error={error}>
      <button type="button" onClick={close}>
        Annulla
      </button>
      <button className="primary" type="submit" disabled={busy}>
        {label}
      </button>
    </DraftActions>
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
      else warn('')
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
  const order = useListOrder()
  return (
    <label>
      {label}
      <select required={!optional} value={initial ?? ''} onChange={(e) => onChange(e.target.value)}>
        {optional && <option value="">Stesso conto</option>}
        {order('accounts', accounts)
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
const firstDate = (account: Account, day = today()) => (account.start > day ? account.start : day)
const presets = {
  fixed: { kind: 'fixed', base: 'average', value: 3420, threshold: 500000 },
  percent: { kind: 'percent', base: 'closing', value: 0.2, threshold: 0 },
  bank: { kind: 'bank', base: 'closing', value: 0, threshold: 0 },
} as const

function newItem(kind: 'rates' | 'locks' | 'duties', account: Account, day?: string): Item {
  const start = firstDate(account, day)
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
      <PrivateInput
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
          {item.exits?.some((e) => !historical(item, e)) && (
            <small>La modalità è bloccata perché hai già registrato uno svincolo.</small>
          )}
          <label>
            Modalità
            <select
              disabled={item.exits?.some((e) => !historical(item, e))}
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
          {item.destination && item.destination !== item.account && (
            <>
              <Num
                label="Giorni per l’accredito"
                unit=""
                value={item.transferDays ?? 0}
                max={365}
                set={(transferDays) => patch({ transferDays })}
              />
              <small>
                Giorni solari tra lo svincolo o la scadenza e l’arrivo sul conto di destinazione. Nel
                frattempo il capitale resta nel patrimonio.
              </small>
            </>
          )}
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
  if (isLock(item)) return { ...data, locks: updateById(data.locks ?? [], item, remove) }
  if (isDuty(item)) return { ...data, duties: updateById(data.duties ?? [], item, remove) }
  return { ...data, rates: updateById(data.rates ?? [], item, remove) }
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
  const start = item.opening?.date ?? item.start
  const point = project(pool, start, start <= today()).days.find(
    (d) => d.date === start && d.account === item.account,
  )
  return point?.free
}

function OpeningFields({ item, patch }: { item: Lock; patch: (s: Partial<Lock>) => void }) {
  const o = item.opening!
  const set = (change: Partial<typeof o>) => patch({ opening: { ...o, ...change } })
  const prior = (item.exits ?? []).filter((e) => historical(item, e))
  const scheduled = (item.exits ?? []).filter((e) => !historical(item, e))
  const exits = (items: Exit[]) => patch({ exits: [...items, ...scheduled] })
  const last = offsetDays(o.date, -1)
  const [when, select] = useState(last)
  const [value, setValue] = useState(0)
  const valid =
    item.start && item.start < o.date && item.end > o.date && item.value > 0 && Number.isFinite(item.notice)
  const estimate = valid ? openingState(item) : undefined
  return (
    <section className="cf-details stack">
      <div className="between">
        <h3>Situazione all’apertura del {date(o.date)}</h3>
        <HelpTip label="Situazione all’apertura">
          Se hai vincolato 2.000 € e ne hai già svincolati 500 €, il capitale residuo è 1.500 €. Le cedole
          sono gli interessi netti già pagati. Il maturato lordo è ancora da liquidare.
        </HelpTip>
      </div>
      <small>
        Controlla la stima con i dati della banca. Le cedole già incassate sono indicate per memoria e non
        generano nuovi movimenti.
      </small>
      {estimate && (
        <div className="cf-note stack">
          <div className="between">Capitale vincolato {amount(estimate.base)}</div>
          <div className="between">
            Ultima liquidazione {estimate.lastPaid ? date(estimate.lastPaid) : 'Nessuna'}
          </div>
          <div className="between">Cedole nette {amount(estimate.paid)}</div>
          <div className="between">Maturato lordo {amount(Math.round(estimate.pending))}</div>
        </div>
      )}
      <details
        open={o.remaining !== undefined || !!o.lastPaid || o.paid !== undefined || o.gross !== undefined}
      >
        <summary>Rettifica importi calcolati</summary>
        <div className="stack">
          <Fields>
            <Num
              unit="€"
              optional
              min={0.01}
              label="Capitale residuo nominale"
              value={o.remaining}
              set={(n) => set({ remaining: Number.isNaN(n) ? undefined : n })}
            />
            <label>
              Ultima liquidazione effettuata
              <input
                type="date"
                min={item.start}
                max={last}
                value={o.lastPaid ?? ''}
                onChange={(e) => set({ lastPaid: e.target.value || undefined })}
              />
            </label>
            <Num
              unit="€"
              optional
              label="Cedole nette già incassate"
              value={o.paid}
              set={(n) => set({ paid: Number.isNaN(n) ? undefined : n })}
            />
            {item.interval !== -1 && (
              <Num
                unit="€"
                optional
                label="Interessi lordi maturati e non liquidati"
                value={o.gross}
                set={(n) => set({ gross: Number.isNaN(n) ? undefined : n })}
              />
            )}
          </Fields>
          <small>
            Riporta gli importi riferiti al capitale residuo fino al {date(last)} incluso. Lascia vuoti i dati
            da stimare secondo il contratto. Zero sostituisce la stima.
          </small>
        </div>
      </details>
      <details open={prior.length > 0}>
        <summary>Svincoli precedenti ({prior.length})</summary>
        <div className="stack">
          {prior.map((e) => (
            <div key={e.date} className="between">
              <span>
                {date(offsetDays(e.date, item.notice))} · {amount(e.value)}
              </span>
              <button
                type="button"
                className="icon danger"
                aria-label="Rimuovi svincolo precedente"
                onClick={() => exits(prior.filter((x) => x !== e))}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <Fields>
            <label>
              Data effettiva di svincolo
              <input type="date" value={when} onChange={(e) => select(e.target.value)} />
            </label>
            <Num label="Importo svincolato" optional unit="€" value={value || undefined} set={setValue} />
          </Fields>
          <button
            type="button"
            disabled={
              !value ||
              !when ||
              when > last ||
              when <= item.start ||
              offsetDays(when, -item.notice) < item.start ||
              prior.some((e) => offsetDays(e.date, item.notice) === when)
            }
            onClick={() => {
              exits([...prior, { date: offsetDays(when, -item.notice), value }])
              setValue(0)
            }}
          >
            Aggiungi svincolo precedente
          </button>
          <small>
            Inserisci la data in cui la banca ha restituito la somma. Il preavviso deve rientrare nella durata
            del contratto.
          </small>
        </div>
      </details>
    </section>
  )
}

function preview(before: Data, after: Data, from: string, end: string, account: string) {
  const totals = (data: Data) => {
    const events = project(data, end).events.filter(
      (e) => e.source === account && e.date >= from && monetary(e),
    )
    return {
      stamp: events.find((e) => e.kind === 'stamp'),
      gross: events.reduce((s, e) => s + (e.kind === 'interest' ? e.sum : 0), 0),
      costs: events.reduce((s, e) => s + (e.kind === 'interest' ? 0 : e.sum), 0),
      unconfirmed: events.reduce((s, e) => s + (e.matched ? 0 : e.sum), 0),
    }
  }
  return { before: totals(before), after: totals(after), from, end }
}

function Editor({ initial: seed, data, save, close, go }: Props & Close & { initial: Item }) {
  const [initial, setInitial] = useState(seed)
  const [mode, choose] = useState<'now' | 'specific' | 'original'>('now')
  const [effective, setEffective] = useState(today())
  const [item, setItem] = useState<Item>(isLock(initial) ? lockAt(initial, today()) : initial)
  const [untouched] = useState(item)
  const [impact, show] = useState<{ data: Data; calculation: ReturnType<typeof preview> }>()
  const { commit, warn, submit } = useCommit(save, close)
  const lock = isLock(item),
    duty = isDuty(item)
  const editing = [...(data.rates ?? []), ...(data.locks ?? []), ...(data.duties ?? [])].some(
    (i) => i.id === item.id,
  )
  const [duration, setDuration] = useState(lock && !editing ? '12' : '')
  const patch = (changes: Partial<Rate & Lock & Duty>) => {
    const next = { ...item, ...changes } as Item
    if (
      isDuty(next) &&
      isDuty(item) &&
      (next.start !== item.start ||
        next.account !== item.account ||
        next.interval !== item.interval ||
        !firstPeriod(next, data.duties ?? []))
    )
      next.firstPeriodStart = undefined
    if (isLock(next) && duration && changes.start !== undefined)
      next.end = plusMonths(next.start, Number(duration))
    setItem(next)
  }
  const account = data.accounts.find((a) => a.id === item.account)!
  const title = lock ? 'vincolo' : duty ? 'profilo di bollo' : 'tasso'
  const free = useMemo(
    () => (lock ? availableAtStart(data, item) : undefined),
    [data, lock, item.id, item.start, item.account, lock && item.opening?.date],
  )
  const dated = editing && mode !== 'original'
  const from = mode === 'now' ? today() : effective
  const since = initial.start
  const earliest = duty && firstPeriod(item, data.duties ?? [])
  const duplicate =
    duty && !editing && data.duties?.find((d) => d.account === item.account && d.start === item.start)
  // Rates need the option on the account, so explain why the list may be shorter than expected.
  const option = lock ? 'locks' : 'rates'
  const excluded =
    !duty &&
    !editing &&
    data.accounts.some((a) => a.kind !== 'cash' && !a.archived && !accountOptions(data, a)[option])
  const previous =
    !lock && !duty && !editing
      ? data.rates
          ?.filter((r) => r.account === item.account && r.start <= item.start)
          .sort((a, b) => b.start.localeCompare(a.start))[0]
      : undefined
  function openAccounts() {
    if (item !== untouched && !confirm('Scartare le modifiche non salvate?')) return
    close()
    go('accounts')
  }
  function submitForm(e: FormEvent) {
    e.preventDefault()
    if (duplicate) return
    if (impact) return void commit(impact.data)
    let next = item
    if (dated) {
      if (from < since || (initial.end && (lock ? from >= initial.end : from > initial.end)))
        return warn('Scegli una data compresa nel periodo originale oppure correggi la condizione originale.')
      if (isLock(initial) && isLock(item)) {
        const { rate, tax, basis, fixed, percent, earlyRate, paid, pending } = item
        const revision = { rate, tax, basis, fixed, percent, earlyRate, paid, pending }
        next =
          from === since
            ? { ...initial, ...revision }
            : {
                ...initial,
                changes: [
                  ...(initial.changes ?? []).filter((c) => c.date !== from),
                  { ...revision, date: from },
                ].sort((a, b) => a.date.localeCompare(b.date)),
              }
      } else if (!isLock(item)) {
        next = {
          ...item,
          start: from,
          ...(from !== since
            ? {
                id: uid(),
                continuation: true,
                ...(isDuty(item) ? { firstPeriodStart: undefined } : { carry: undefined }),
              }
            : {}),
        }
      }
    }
    if (!isLock(next) && !isDuty(next) && next.start !== account.start) next = { ...next, carry: undefined }
    const problem = editorError(data, next)
    if (problem) return warn(problem)
    try {
      const updated = update(data, next)
      validateYields(updated)
      if (!dated && free !== undefined && isLock(next) && openingState(next).base > free)
        return warn('Capitale superiore alla stima disponibile il giorno di decorrenza.')
      if (editing) {
        const start = dated ? from : since < item.start ? since : item.start
        const end = isLock(next) ? next.end : plusMonths(start, 12)
        show({ data: updated, calculation: preview(data, updated, start, end, next.account) })
        warn('')
        return
      }
      void commit(updated)
    } catch (error) {
      warn((error as Error).message)
    }
  }
  if (impact) {
    const { before, after, from, end } = impact.calculation
    return (
      <Modal title="Impatto della modifica" onClose={() => show(undefined)}>
        <div className="cf-terms stack">
          <p>
            Stime per {account.name} dal {date(from)} al {date(end)}, inclusi gli altri prodotti sul conto.
          </p>
          <div className="cf-note">
            {dated
              ? 'Le condizioni precedenti restano valide fino al giorno prima della modifica.'
              : 'La correzione ricalcola lo storico originale.'}{' '}
            Le registrazioni confermate restano in archivio.
          </div>
          {(
            [
              ['Interessi lordi', 'gross'],
              ['Ritenute e costi', 'costs'],
              ['Flussi ancora da confermare', 'unconfirmed'],
            ] as const
          ).map(([label, key]) => (
            <div className="between" key={key}>
              <strong>{label}</strong>
              <span>
                {amount(before[key])} → {amount(after[key])}
              </span>
            </div>
          ))}
          <div className="between cf-line">
            Differenza sui flussi previsti <b>{amount(after.unconfirmed - before.unconfirmed)}</b>
          </div>
          {duty && after.stamp && <StampDetails event={after.stamp} expanded />}
          <DraftActions error={submit.error}>
            <button onClick={() => show(undefined)}>Indietro</button>
            <button className="primary" disabled={submit.busy} onClick={() => void commit(impact.data)}>
              Conferma modifica
            </button>
          </DraftActions>
        </div>
      </Modal>
    )
  }
  return (
    <Modal title={(editing ? 'Modifica ' : 'Nuovo ') + title} onClose={close}>
      <form
        key={initial.id}
        data-draft-key={initial.id}
        className="cf-terms stack"
        onSubmit={submitForm}
        onInvalid={(e) => {
          const target = e.target as HTMLElement
          const details = target.closest('details')
          if (details) details.open = true
        }}
      >
        {editing && (
          <>
            <label>
              Come vuoi applicare la modifica?
              <select
                autoFocus={initial.id !== seed.id}
                value={mode}
                onChange={(e) => {
                  const choice = e.target.value as typeof mode
                  choose(choice)
                  setDuration('')
                  warn('')
                  setItem(
                    choice !== 'original' && isLock(initial)
                      ? lockAt(initial, choice === 'specific' ? effective : today())
                      : initial,
                  )
                }}
              >
                <option value="now">Applica da oggi</option>
                <option value="specific">Applica da una data specifica</option>
                <option value="original">Correggi la condizione originale, ricalcolando lo storico</option>
              </select>
            </label>
            {mode === 'specific' && (
              <label>
                Data di variazione
                <input
                  required
                  type="date"
                  min={initial.start}
                  max={initial.end && (lock ? offsetDays(initial.end, -1) : initial.end)}
                  value={effective}
                  onChange={(e) => {
                    setEffective(e.target.value)
                    if (isLock(initial)) setItem(lockAt(initial, e.target.value))
                  }}
                />
              </label>
            )}
            {dated && earliest && (
              <div className="cf-note">
                Per modificare l’inizio del primo periodo di bollo, correggi la condizione originale.
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      choose('original')
                      setItem(initial)
                      warn('')
                    }}
                  >
                    Correggi primo periodo di bollo
                  </button>
                </div>
              </div>
            )}
            {dated && (
              <div className="cf-note">
                {account.name} · Da {date(from)}. Le revisioni successive già registrate rimangono valide.
              </div>
            )}
          </>
        )}
        {dated && lock ? (
          <>
            <Fields>
              <Num label="Tasso annuo lordo" value={item.rate} set={(rate) => patch({ rate })} />
              <Num label="Ritenuta" value={item.tax} set={(tax) => patch({ tax })} />
              <label>
                Base annua
                <select
                  value={item.basis}
                  onChange={(e) =>
                    patch({
                      basis: e.target.value === 'actual' ? 'actual' : +e.target.value === 360 ? 360 : 365,
                    })
                  }
                >
                  <option value="365">ACT/365</option>
                  <option value="actual">ACT/ACT</option>
                  <option value="360">ACT/360</option>
                </select>
              </label>
            </Fields>
            {item.release !== 'none' && (
              <Fields>
                <Num
                  unit="€"
                  optional
                  label="Penale fissa"
                  value={item.fixed}
                  set={(n) => patch({ fixed: Number.isFinite(n) ? n : undefined })}
                />
                <Num
                  optional
                  label="Penale sul capitale"
                  value={item.percent}
                  set={(n) => patch({ percent: Number.isFinite(n) ? n : undefined })}
                />
                <label>
                  Interessi liquidati
                  <select value={item.paid} onChange={(e) => patch({ paid: e.target.value as Lock['paid'] })}>
                    <option value="keep">Conservati</option>
                    <option value="recover">Recuperati</option>
                  </select>
                </label>
                <label>
                  Interessi in corso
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
              </Fields>
            )}
            <small>
              Per correggere capitale, date contrattuali o dati iniziali scegli la correzione originale.
            </small>
          </>
        ) : (
          <>
            {!dated && (
              <Accounts
                label="Conto"
                accounts={data.accounts.filter(
                  (a) => duty || (editing && a.id === initial.account) || accountOptions(data, a)[option],
                )}
                initial={item.account}
                onChange={(id) => {
                  const a = data.accounts.find((a) => a.id === id)!
                  patch({
                    account: id,
                    ...(lock && item.opening
                      ? { opening: { ...item.opening, date: a.start } }
                      : { start: a.start > item.start ? a.start : item.start }),
                  })
                }}
              />
            )}
            {excluded && (
              <small>
                Non trovi un conto? Attiva {lock ? 'Vincoli' : 'Remunerazione'} nelle sue caratteristiche.{' '}
                <button type="button" className="cf-link" onClick={openAccounts}>
                  Vai ai conti
                </button>
              </small>
            )}
            {previous && (
              <div role="status" className="cf-note">
                {previous.start === item.start ? (
                  <>
                    {account.name} ha già un tasso dal {date(previous.start)}. Per correggerlo usa la matita
                    nella scheda del conto, oppure scegli un’altra decorrenza.
                  </>
                ) : (
                  <>
                    {previous.end && previous.end < item.start ? 'Ultimo tasso' : 'Tasso attuale'}{' '}
                    {pct(previous.rate)} dal {date(previous.start)}
                    {previous.end && ' al ' + date(previous.end)}.
                    {(!previous.end || previous.end >= item.start) &&
                      ' Il nuovo lo sostituirà dal ' + date(item.start) + '.'}
                  </>
                )}
              </div>
            )}
            {lock && (
              <>
                <label className="cf-check">
                  <input
                    type="checkbox"
                    checked={!!item.opening}
                    onChange={(e) => {
                      patch(
                        e.target.checked
                          ? { opening: { date: account.start }, start: offsetDays(account.start, -30) }
                          : {
                              opening: undefined,
                              start: account.start,
                              exits: item.exits?.filter((x) => !historical(item, x)),
                            },
                      )
                    }}
                  />
                  Vincolo già attivo al saldo iniziale del {date(account.start)}
                </label>
                <div className="fin-row fin-nowrap">
                  <small>
                    Seleziona se il vincolo è iniziato prima del {date(account.start)} ed era ancora attivo
                    quel giorno. Cashflow calcola anche gli interessi precedenti. Il capitale fa già parte del
                    saldo del conto e non viene aggiunto di nuovo.
                  </small>
                  <HelpTip label="Vincolo preesistente">
                    Se segui il conto dal 1° gennaio e il vincolo è iniziato in ottobre, seleziona la casella
                    e indica la decorrenza di ottobre. Se inizia il 1° gennaio, lascia la casella vuota.
                  </HelpTip>
                </div>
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
                    label={item.opening ? 'Capitale originario' : 'Capitale'}
                    unit="€"
                    value={item.value}
                    min={0.01}
                    set={(value) => patch({ value })}
                  />
                </Fields>
                {free !== undefined && (
                  <p className="cf-note">
                    Liquidità libera prevista il {date(item.opening?.date ?? item.start)} prima del vincolo{' '}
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
            {!dated && (
              <div className={lock ? 'cf-lock-dates' : 'grid2'}>
                <label>
                  Decorrenza
                  <input
                    type="date"
                    required
                    min={lock && item.opening ? '1900-01-01' : account.start}
                    max={lock && item.opening ? offsetDays(account.start, -1) : '2199-12-30'}
                    value={item.start}
                    onChange={(e) => patch({ start: e.target.value })}
                  />
                </label>
                {lock && (
                  <label>
                    Durata
                    <select
                      value={duration}
                      onChange={(e) => {
                        const months = e.target.value
                        setDuration(months)
                        if (months) patch({ end: plusMonths(item.start, Number(months)) })
                      }}
                    >
                      <option value="">Personalizzata</option>
                      {[3, 6, 12, 24, 36, 48, 60].map((n) => (
                        <option key={n} value={n}>
                          {n} mesi
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!duplicate && (
                  <label>
                    {lock ? 'Scadenza' : 'Ultimo giorno (facoltativo)'}
                    <input
                      type="date"
                      required={lock}
                      min={lock && item.start ? offsetDays(item.start, 1) : item.start}
                      max="2199-12-31"
                      value={item.end ?? ''}
                      onChange={(e) => {
                        if (lock) setDuration('')
                        patch({ end: e.target.value || undefined })
                      }}
                    />
                  </label>
                )}
              </div>
            )}
            {duplicate ? (
              <div role="status" className="cf-note">
                {account.name} ha già un profilo di bollo dal {date(duplicate.start)}. Modifica il profilo
                salvato o scegli una decorrenza diversa per crearne uno nuovo.
              </div>
            ) : lock ? (
              <>
                {!dated && (
                  <small>
                    Scegli una durata per calcolare la scadenza dalla decorrenza oppure inserisci la scadenza
                    a mano.
                  </small>
                )}
                <small>Gli interessi maturano dalla decorrenza fino al giorno prima della scadenza.</small>
              </>
            ) : (
              <small>
                La nuova decorrenza sostituisce le condizioni precedenti anche dopo la sua scadenza. Registra
                un altro periodo per il tasso o il profilo successivo.
              </small>
            )}
            {!duplicate && (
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
            )}
            {duplicate ? null : duty ? (
              <>
                <DutyFields item={item} patch={patch} />
                {!dated && earliest && (
                  <FirstStamp item={item} earliest={earliest} editing={editing} patch={patch} />
                )}
              </>
            ) : (
              <>
                <InterestFields item={item} accounts={data.accounts} patch={patch} />
                {!lock && !dated && item.start === account.start && (
                  <Num
                    label="Interessi lordi già maturati prima del saldo iniziale"
                    unit="€"
                    optional
                    value={item.carry}
                    set={(n) => patch({ carry: Number.isFinite(n) ? n : undefined })}
                  />
                )}
                {lock ? (
                  <LockFields item={item} patch={patch} accounts={data.accounts} />
                ) : (
                  <RateFields item={item} patch={patch} />
                )}
                {lock && item.opening && <OpeningFields item={item} patch={patch} />}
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
          </>
        )}
        {duplicate ? (
          <DraftActions>
            <button type="button" onClick={close}>
              Annulla
            </button>
            <button
              className="primary"
              type="button"
              onClick={() => {
                setInitial(duplicate)
                setItem(duplicate)
                choose('original')
                warn('')
              }}
            >
              Modifica profilo esistente
            </button>
          </DraftActions>
        ) : (
          <Submit
            label={editing ? 'Anteprima modifica' : 'Salva ' + (duty ? 'profilo' : title)}
            {...submit}
          />
        )}
      </form>
    </Modal>
  )
}

function EarlyExit({ lock, data, save, close }: Props & Close & { lock: Lock }) {
  const { privateMode } = useContext(ScreenContext)
  const { commit, submit } = useCommit(save, close)
  const max = remaining(lock)
  const last = offsetDays(lock.end, -1 - lock.notice)
  const first = lock.opening?.date ?? (lock.notice ? lock.start : offsetDays(lock.start, 1))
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
    if (!quote) return
    const name = (id: string) => data.accounts.find((a) => a.id === id)?.name
    const destination = lock.destination ?? lock.account
    if (privateMode && !confirm('Mostrare gli importi dello svincolo per verificare la richiesta?')) return
    if (
      !confirm(
        [
          'Registrare lo svincolo su Cashflow?',
          lock.name + ' · ' + name(lock.account),
          money(exit.value) +
            ' disponibili dal ' +
            date(
              offsetDays(
                quote.date,
                lock.destination && lock.destination !== lock.account ? (lock.transferDays ?? 0) : 0,
              ),
            ) +
            ' su ' +
            name(destination),
          'Capitale residuo ' + money(residue),
          'Differenza di rendimento ' + money(quote.net - quote.fullNet),
          'Dovrai richiederlo separatamente alla banca.',
        ].join('\n'),
      )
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
              Capitale disponibile dal{' '}
              <strong>
                {date(
                  offsetDays(
                    quote.date,
                    lock.destination && lock.destination !== lock.account ? (lock.transferDays ?? 0) : 0,
                  ),
                )}
              </strong>
              . Capitale residuo <b>{amount(residue)}</b>.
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
                {term.firstPeriodStart ? (
                  <span> · Primo bollo dal {date(term.firstPeriodStart)}</span>
                ) : (
                  i === sorted.length - 1 &&
                  firstPeriod(term, []) && (
                    <span>
                      {' '}
                      · Primo bollo dal {date(term.start)}. Se il deposito era già attivo, verifica il primo
                      periodo.
                    </span>
                  )
                )}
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

type LockProps = Props & {
  item: Lock
  edit: (x: Lock) => void
  remove: (x: Lock) => void
  withdraw: (x: Lock) => void
}
function LockBody({ item, data, save, edit, remove, withdraw }: LockProps) {
  const now = today()
  const active = lockAt(item, now)
  const principal = remaining(item)
  const name = (id?: string) => data.accounts.find((a) => a.id === (id || item.account))?.name
  const canExit =
    item.release !== 'none' && principal > 0 && offsetDays(item.start, Math.max(1, item.notice)) < item.end
  return (
    <>
      <div className="stack">
        <small>
          {releaseNames[item.release]}
          {item.release !== 'none' ? ' · ' + item.notice + ' giorni di preavviso' : ''}
        </small>
        {item.opening && (
          <small>
            Al {date(item.opening.date)} · capitale residuo {amount(openingState(item).original)}
          </small>
        )}
        {item.changes?.length ? (
          <details>
            <summary>Storico condizioni</summary>
            {[{ date: item.start, rate: item.rate, tax: item.tax }, ...item.changes].map((c) => (
              <p key={c.date}>
                {date(c.date)} · Tasso {pct(c.rate)} · Ritenuta {pct(c.tax)}
              </p>
            ))}
          </details>
        ) : null}
        <details>
          <summary>Condizioni e destinazione</summary>
          <p>
            Ritenuta {pct(active.tax)} · {active.basis === 'actual' ? 'ACT/ACT' : 'ACT/' + active.basis}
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
                Interessi liquidati {active.paid === 'keep' ? 'conservati' : 'recuperati dalla banca'}.
                Interessi in corso · {pendingNames[active.pending]}
                {active.pending === 'reprice' ? ' ' + pct(active.earlyRate ?? 0) : ''}.
              </p>
              <p>
                Penali {amount(active.fixed ?? 0)} + {pct(active.percent ?? 0)}
              </p>
            </>
          )}
          {active.notes && <p>{active.notes}</p>}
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
    </>
  )
}

function LockCard(props: LockProps) {
  const { item, data } = props
  const now = today()
  const active = lockAt(item, now)
  return (
    <section className="panel cf-lock">
      <div className="between">
        <h2 className="row">
          <LockKeyhole />
          {item.name}
        </h2>
        <span className="badge">{lockStatus(item, now)}</span>
      </div>
      <div>
        <small>{data.accounts.find((a) => a.id === item.account)?.name} · Capitale iniziale</small>
        <div className="cf-money amount">{money(item.value)}</div>
        <div className="row">
          <b className="positive">{pct(active.rate)} lordo annuo</b>{' '}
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
      <LockBody {...props} />
    </section>
  )
}

function LockTable({ items, ...props }: Omit<LockProps, 'item'> & { items: Lock[] }) {
  const { data } = props
  const now = today()
  const bank = (item: Lock) => data.accounts.find((a) => a.id === item.account)?.name
  const columns: Column<Lock>[] = [
    { key: 'account', label: 'Conto', by: 'account', level: 3, underName: true, cell: bank },
    {
      key: 'remaining',
      label: 'Residuo oggi',
      by: 'remaining',
      level: 0,
      num: true,
      cell: (l) => {
        const left = lockedToday(l, now)
        return left === undefined ? '—' : amount(left)
      },
      total: amount(items.reduce((s, l) => s + (lockedToday(l, now) ?? 0), 0)),
    },
    {
      key: 'rate',
      label: 'Tasso lordo',
      by: 'rate',
      level: 2,
      num: true,
      cell: (l) => pct(lockAt(l, now).rate),
    },
    { key: 'end', label: 'Scadenza', by: 'end', level: 1, num: true, cell: (l) => date(l.end) },
    {
      key: 'status',
      label: 'Stato',
      by: 'status',
      level: 2,
      cell: (l) => <span className="badge">{lockStatus(l, now)}</span>,
    },
  ]
  return (
    <section className="panel table-panel">
      <DataTable
        label="Vincoli"
        group="locks"
        name="Nome"
        columns={columns}
        rows={items}
        footer="Totale"
        details={(item) => (
          <>
            <Pairs>
              <Pair label="Capitale iniziale">{amount(item.value)}</Pair>
              <Pair label="Decorrenza">{date(item.start)}</Pair>
              <Pair label="Interessi">{cycle(item.interval)}</Pair>
              {item.renew && <Pair label="Rinnovo">Automatico</Pair>}
            </Pairs>
            <LockBody {...props} item={item} />
          </>
        )}
      />
    </section>
  )
}

type TermsProps = Props & { edit: (x: Item) => void; remove: (x: Item) => void }
function AccountTerms({
  account: a,
  data,
  go,
  baselineDate,
  edit,
  remove,
}: TermsProps & { account: Account }) {
  const canAddRate = !a.archived && accountOptions(data, a).rates
  const rates = (data.rates ?? []).filter((t) => t.account === a.id)
  const portfolios = data.invest?.portfolios.filter((p) => p.account === a.id) ?? []
  const duties = (data.duties ?? []).filter((t) => t.account === a.id)
  return (
    <>
      <div className={canAddRate || rates.length ? 'grid2' : 'stack'}>
        {(canAddRate || rates.length > 0) && (
          <div className="stack">
            <div className="between">
              <h3>Interessi sulla giacenza</h3>
              {canAddRate && (
                <button onClick={() => edit(newItem('rates', a, baselineDate))}>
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
        )}
        <div className="stack">
          <div className="between">
            <h3>{portfolios.length ? 'Bollo e commissioni sul conto' : 'Bollo e commissioni'}</h3>
            {!a.archived && (
              <button onClick={() => edit(newItem('duties', a, baselineDate))}>
                <Plus />
                Nuovo profilo di bollo
              </button>
            )}
          </div>
          {duties.length ? (
            <History terms={duties} edit={edit} remove={remove} />
          ) : (
            <p>
              {portfolios.length
                ? 'Nessun bollo o commissione sulla liquidità.'
                : 'Nessun addebito impostato.'}
            </p>
          )}
        </div>
      </div>
      {portfolios.length > 0 && (
        <div className="stack">
          <div className="between">
            <h3>Bollo sul portafoglio titoli</h3>
            {!baselineDate && <button onClick={() => go('portfolios')}>Modifica in Investimenti</button>}
          </div>
          {portfolios.map(({ id, name, duty }) => (
            <div key={id}>
              <strong>{name}</strong>
              {duty ? (
                <>
                  <span>
                    {' '}
                    · {pct(duty.rate)} annuo · {cycle(duty.interval)}
                  </span>
                  <br />
                  <small>
                    Dal {date(duty.start)} · Primo bollo dal {date(duty.firstPeriodStart ?? duty.start)}
                  </small>
                </>
              ) : (
                <span> · Nessun profilo impostato</span>
              )}
            </div>
          ))}
          <small>Il bollo si calcola sul valore dei titoli e si addebita su questo conto.</small>
        </div>
      )}
    </>
  )
}

function RateTable({ items, ...props }: TermsProps & { items: Account[] }) {
  const { data } = props
  const now = today()
  const terms = new Map(
    items.map((a) => {
      const own = <T extends Rate | Duty>(all: T[] = []) => all.filter((t) => t.account === a.id)
      const rates = own(data.rates)
      const next = rates.filter((r) => r.start > now).sort((x, y) => x.start.localeCompare(y.start))[0]
      return [a.id, { rate: termAt(rates, now), next, duty: termAt(own(data.duties), now) }]
    }),
  )
  const of = (a: Account) => terms.get(a.id)!
  const columns: Column<Account>[] = [
    {
      key: 'rate',
      label: 'Tasso lordo',
      level: 0,
      num: true,
      value: (a) => of(a).rate?.rate,
      cell: (a) => {
        const { rate, next } = of(a)
        return (
          <>
            {rate ? pct(rate.rate) : '—'}
            {!!rate?.tiers?.length && <small className="cf-under">A scaglioni</small>}
            {next && (
              <small className="cf-under">
                {pct(next.rate)} dal {date(next.start)}
              </small>
            )}
          </>
        )
      },
    },
    {
      key: 'start',
      label: 'Decorrenza',
      level: 2,
      num: true,
      value: (a) => of(a).rate?.start,
      cell: (a) => {
        const { rate } = of(a)
        return rate ? date(rate.start) : '—'
      },
    },
    {
      key: 'tax',
      label: 'Ritenuta',
      level: 3,
      num: true,
      value: (a) => of(a).rate?.tax,
      cell: (a) => {
        const { rate } = of(a)
        return rate ? pct(rate.tax) : '—'
      },
    },
    {
      key: 'interval',
      label: 'Liquidazione',
      level: 3,
      cell: (a) => {
        const { rate } = of(a)
        return rate ? cycle(rate.interval) : '—'
      },
    },
    {
      // A fixed amount and a percentage have no common measure, so this column has no order.
      key: 'duty',
      label: 'Bollo e costi',
      level: 1,
      num: true,
      cell: (a) => {
        const { duty } = of(a)
        if (!duty) return '—'
        return (
          <>
            {duty.kind === 'bank' ? (
              'A carico della banca'
            ) : duty.kind === 'percent' ? (
              pct(duty.value) + ' annuo'
            ) : (
              <>{amount(duty.value)} annui</>
            )}
            {!!duty.fee && <small className="cf-under">Commissioni {amount(duty.fee)}</small>}
          </>
        )
      },
    },
  ]
  return (
    <section className="panel table-panel">
      <DataTable
        label="Tassi e costi"
        name="Conto"
        sub={(a) => (
          <small>{[accountSubtitle(a), a.archived && 'Archiviato'].filter(Boolean).join(' · ')}</small>
        )}
        columns={columns}
        rows={items}
        footer=""
        focusId={props.focusAccount}
        details={(a) => <AccountTerms {...props} account={a} />}
      />
    </section>
  )
}

export function Terms(props: Props) {
  const { data, page, save, go } = props
  const [editing, edit] = useState<Item>()
  const [exit, withdraw] = useState<Lock>()
  const locks = page === 'locks'
  const [view, setView] = useView(locks ? 'locks' : 'rates')
  const order = useListOrder()
  const byMaturity = [...(data.locks ?? [])].sort(
    (a, b) =>
      Number(b.account === props.focusAccount) - Number(a.account === props.focusAccount) ||
      a.end.localeCompare(b.end),
  )
  const listed = order('accounts', data.accounts)
    .filter(
      (a) =>
        (!a.archived && a.kind !== 'cash') ||
        [...(data.rates ?? []), ...(data.duties ?? [])].some((t) => t.account === a.id),
    )
    .sort((a, b) => Number(b.id === props.focusAccount) - Number(a.id === props.focusAccount))
  const valid = data.accounts.filter((a) => a.kind !== 'cash' && !a.archived)
  const eligible = valid.filter((a) => accountOptions(data, a)[locks ? 'locks' : 'rates'])
  const first = eligible.find((a) => a.id === props.focusAccount) ?? eligible[0]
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
            {!valid.length
              ? 'Aggiungi o riattiva un conto corrente o un conto deposito per configurare tassi e vincoli.'
              : !first
                ? locks
                  ? 'Per aggiungere un vincolo, attiva Vincoli nella modifica del conto.'
                  : 'Per aggiungere un tasso, attiva Remunerazione nella modifica del conto. Puoi comunque configurare bollo e commissioni.'
                : locks
                  ? 'Le somme impegnate restano nel patrimonio. Puoi simulare uno svincolo prima di registrarlo.'
                  : 'Configura il tasso sulla liquidità libera e il bollo sull’intero conto.'}
          </p>
          {!locks && !props.baselineDate && (
            <>
              {!!data.invest?.portfolios.length && (
                <small className="cf-elsewhere">
                  Cerchi il bollo sui titoli? Si imposta in{' '}
                  <button className="cf-link" onClick={() => go('portfolios')}>
                    Investimenti → Portafogli
                  </button>
                </small>
              )}
              {data.cards.some((c) => !c.archived) && (
                <small className="cf-elsewhere">
                  Per il bollo delle carte, modifica la carta in{' '}
                  <button className="cf-link" onClick={() => go('cards')}>
                    Carte di credito
                  </button>
                </small>
              )}
            </>
          )}
        </div>
        <div className="row">
          {locks && <OrderControl group="locks" items={byMaturity} />}
          {!!(locks ? byMaturity : listed).length && <ViewToggle view={view} change={setView} />}
          {first ? (
            <button
              className="primary"
              onClick={() => edit(newItem(locks ? 'locks' : 'rates', first, props.baselineDate))}
            >
              <Plus />
              {locks ? 'Nuovo vincolo' : 'Nuovo tasso'}
            </button>
          ) : (
            <button className="primary" onClick={() => go('accounts')}>
              {valid.length ? 'Gestisci conti' : 'Aggiungi un conto'}
            </button>
          )}
        </div>
      </section>
      {locks && view === 'table' ? (
        !!byMaturity.length && (
          <LockTable
            {...props}
            items={order('locks', byMaturity)}
            edit={edit}
            remove={remove}
            withdraw={withdraw}
          />
        )
      ) : locks ? (
        <div className="grid2">
          {order('locks', byMaturity).map((item) => (
            <LockCard key={item.id} item={item} edit={edit} remove={remove} withdraw={withdraw} {...props} />
          ))}
        </div>
      ) : view === 'table' ? (
        !!listed.length && <RateTable {...props} items={listed} edit={edit} remove={remove} />
      ) : (
        listed.map((a) => (
          <section key={a.id} className="panel stack">
            <div className="between">
              <h2>{a.name}</h2>
              <small>
                {accountSubtitle(a)}
                {a.archived && ' · Archiviato'}
              </small>
            </div>
            <AccountTerms {...props} account={a} edit={edit} remove={remove} />
          </section>
        ))
      )}
      {editing && <Editor {...props} initial={editing} close={() => edit(undefined)} />}
      {exit && <EarlyExit {...props} lock={exit} close={() => withdraw(undefined)} />}
    </div>
  )
}
