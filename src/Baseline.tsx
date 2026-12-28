import { useListOrder, DraftListOrder } from './ListOrderControl'
import { accountSubtitle } from './accountOptions'
import { useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, PencilLine } from 'lucide-react'
import type { Data, Props } from './types'
import { schema, validate } from './schema'
import { records, forecast, money, today } from './model'
import { wealthAt, valuation } from './analytics'
import { pretty, rhythm } from './MoveForm'
import { Operations } from './Operations'
import { book } from './invest'
import { Finance } from './Finance'
import { Terms } from './Terms'
import { Insights } from './Insights'
import { openingState } from './yields'
import './baseline.css'

const steps = [
  {
    page: 'date',
    short: 'Data',
    title: 'Da quale data vuoi iniziare?',
    help: 'Scegli il giorno da cui vuoi seguire le tue finanze. Per ogni conto potrai usare una data diversa, ad esempio quella del primo estratto disponibile.',
  },
  {
    page: 'accounts',
    short: 'Conti',
    title: 'Conti e liquidità',
    help: 'Inserisci conti correnti, contanti e depositi. Puoi creare la liquidità del broker anche nel passaggio Patrimonio. Indica il saldo di inizio giornata, compreso il capitale vincolato. Evita di registrare come entrata lo stesso importo.',
  },
  {
    page: 'cards',
    short: 'Carte',
    title: 'Carte e debiti residui',
    help: 'Collega ogni carta al conto di addebito. Riporta il debito maturato prima della data iniziale e verifica la data proposta per il primo pagamento. Non reinserire gli acquisti già compresi in quel debito.',
  },
  {
    page: 'locks',
    short: 'Vincoli',
    title: 'Depositi e vincoli esistenti',
    help: 'Il conto deposito va inserito tra i conti. Per un vincolo già attivo indica le date del contratto, il capitale residuo e gli interessi precedenti. Il saldo iniziale comprende la parte libera e quella vincolata. Registrare un vincolo riduce la parte libera senza aumentare il saldo.',
  },
  {
    page: 'rates',
    short: 'Interessi',
    title: 'Interessi maturati',
    help: 'Per la quota libera inserisci il tasso e gli interessi lordi maturati prima del saldo iniziale, ancora da liquidare. Gli interessi già incassati fanno parte del saldo. Per quelli dei vincoli usa il passaggio precedente.',
  },
  {
    page: 'assets',
    short: 'Patrimonio',
    title: 'Attività e passività',
    help: 'Per i titoli scegli un conto esistente o crea la liquidità del broker. Registra beni, investimenti manuali e debiti residui. Conti, vincoli e debiti delle carte sono già inclusi nel patrimonio.',
  },
  {
    page: 'recurring',
    short: 'Ricorrenze',
    title: 'Ricorrenze in essere',
    help: 'Per ogni operazione ricorrente inizia dal primo pagamento o accredito ancora da registrare. Controlla che il saldo iniziale non lo includa già.',
  },
  {
    page: 'review',
    short: 'Riepilogo',
    title: 'Riepilogo e conferma',
    help: 'Controlla date e importi. Puoi tornare a qualsiasi passaggio prima della conferma.',
  },
] as const

const amount = (n: number) => <strong className="amount">{money(n)}</strong>
const reviewIndex = steps.length - 1

function Review({ draft, date, jump }: { draft: Data; date: string; jump: (step: number) => void }) {
  const order = useListOrder()
  const row = forecast(draft, date.slice(0, 7), '', true).rows[+date.slice(-2) - 1]
  const movements = draft.assets.length
    ? records(draft, '1900-01-01', date).filter((e) => e.item.splits?.some((p) => p.asset))
    : []
  const wealth = wealthAt(draft.assets, row, movements, draft.invest)
  const instruments = new Map([...draft.accounts, ...draft.cards].map((a) => [a.id, a.name]))
  const available = row.available ?? row.total
  const future = draft.accounts.filter((a) => a.start > date)
  const negative = draft.accounts.filter((a) => (row.locked?.[a.id] ?? 0) > 0 && (row.free?.[a.id] ?? 0) < 0)
  const groups: ReactNode[][] = [
    order('accounts', draft.accounts).map((a) => (
      <div key={a.id} className="between">
        <div>
          <b>{a.name}</b>
          <small>{accountSubtitle(a)}</small>
          <small>Saldo iniziale · {pretty(a.start)}</small>
        </div>
        {amount(a.value)}
      </div>
    )),
    order('cards', draft.cards).map((c) => (
      <div key={c.id} className="between">
        <div>
          <b>{c.name}</b>
          <small>
            Dal {pretty(c.start)} · {instruments.get(c.account)}
            {c.openingDue && ' · Addebito ' + pretty(c.openingDue)}
            {c.openingInCycle && ' · Spese iniziali prima del bollo'}
          </small>
        </div>
        {c.openingDebt ? amount(-c.openingDebt) : <small>Nessun debito iniziale</small>}
      </div>
    )),
    order('locks', draft.locks ?? []).map((l) => (
      <div key={l.id} className="between">
        <div>
          <b>{l.name}</b>
          <small>
            {instruments.get(l.account)} · {pretty(l.start)} – {pretty(l.end)}
          </small>
          {l.opening && (
            <small>Capitale ancora vincolato al {pretty(l.opening.date)} (esclusi gli interessi)</small>
          )}
        </div>
        {amount(l.opening ? openingState(l).original : l.value)}
      </div>
    )),
    [
      ...(draft.rates ?? []).map((r) => (
        <div key={r.id} className="between">
          <div>
            <b>{instruments.get(r.account)}</b>
            <small>
              Tasso base {r.rate.toLocaleString('it-IT')}% dal {pretty(r.start)} · Lordo iniziale
            </small>
          </div>
          {amount(r.carry ?? 0)}
        </div>
      )),
      ...(draft.duties ?? []).map((d) => (
        <div key={d.id} className="between">
          <b>{instruments.get(d.account)}</b>
          <span>Bollo e costi dal {pretty(d.start)}</span>
        </div>
      )),
      ...(draft.locks ?? [])
        .filter((l) => l.opening)
        .map((l) => {
          const { pending, paid } = openingState(l)
          return (
            <div key={l.id} className="between">
              <div>
                <b>{l.name}</b>
                <small>
                  Lordo iniziale sul vincolo · {pretty(l.opening!.date)}
                  {l.opening?.gross === undefined && ' · Stima'}
                </small>
                {paid > 0 && <small>Netto già liquidato · {amount(paid)}</small>}
              </div>
              {amount(Math.round(pending))}
            </div>
          )
        }),
    ],
    draft.assets.map((a) => {
      const v = valuation(a, date, movements)
      return (
        <div key={a.id} className="between">
          <div>
            <b>{a.name}</b>
            <small>
              {a.kind} ·{' '}
              {v ? 'Ultima valutazione ' + pretty(v.date) : 'Prima valutazione ' + pretty(a.history[0].date)}
            </small>
          </div>
          {v ? amount(a.debt ? -v.value : v.value) : <small>Fuori periodo</small>}
        </div>
      )
    }),
    draft.moves
      .filter((m) => m.frequency)
      .map((m) => (
        <div key={m.id} className="between">
          <div>
            <b>{m.name}</b>
            <small>
              {instruments.get(m.account)} · {rhythm(m)} dal {pretty(m.start)}
              {m.end && ' al ' + pretty(m.end)}
              {m.paused ? ' · Sospesa' : m.status === 'cancelled' ? ' · Annullata' : ''}
            </small>
          </div>
          {amount(m.value)}
        </div>
      )),
  ]
  return (
    <>
      <section className="panel stack">
        <h2>Situazione a fine giornata · {pretty(date)}</h2>
        <p>
          I totali includono i movimenti confermati fino a questa data. I saldi iniziali e lo sblocco dei
          vincoli non generano entrate.
        </p>
        <div className="grid3 metric-grid">
          {(
            [
              ['Saldo dei conti', row.total],
              ['Di cui ancora vincolati', Object.values(row.locked ?? {}).reduce((n, x) => n + x, 0)],
              ['Liquidità libera', available],
              ['Debito carte', row.cardDebt],
              ['Interessi netti da liquidare', row.accrued ?? 0],
              ['Titoli', draft.invest ? book(draft.invest, date).reduce((s, p) => s + p.value, 0) : 0],
              ['Patrimonio netto', wealth.net],
            ] as const
          ).map(([label, n]) => (
            <div className="cf-opening-number" key={label}>
              <small>{label}</small>
              {amount(n)}
            </div>
          ))}
        </div>
        {future.length > 0 && (
          <div className="alert">
            Questi conti iniziano dopo la data di riferimento e non partecipano ancora ai totali.{' '}
            {future.map((a) => a.name + ' (' + pretty(a.start) + ')').join(', ')}
          </div>
        )}
        {negative.length > 0 && (
          <div className="alert">
            Il capitale vincolato supera il saldo. Controlla {negative.map((a) => a.name).join(', ')}.
          </div>
        )}
      </section>
      <div className="grid2">
        {groups.map((lines, i) => (
          <section className="panel cf-opening-group" key={i}>
            <div className="between">
              <h3>{steps[i + 1].title}</h3>
              <button
                className="icon"
                aria-label={'Rivedi ' + steps[i + 1].short}
                onClick={() => jump(i + 1)}
              >
                <PencilLine />
              </button>
            </div>
            {lines.length ? lines : <small>Nessun elemento</small>}
          </section>
        ))}
      </div>
    </>
  )
}

export function Baseline(props: Props) {
  const { data, go, save, onDirtyChange } = props
  const [start] = useState(data)
  const [draft, setDraft] = useState(start)
  const [date, setDate] = useState(start.baselineDate ?? today())
  const [month, setMonth] = useState(date.slice(0, 7))
  const [index, step] = useState(0)
  const [focusAccount, focus] = useState<string>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const current = steps[index]
  const reviewing = index === reviewIndex
  const valid = date >= '1901-01-01' && date <= today() && date.length === 10
  const dirty = draft !== start || date !== (start.baselineDate ?? today())
  const established = start.accounts.length || start.moves.length || start.assets.length
  function jump(i: number, id?: string) {
    if (busy || i < 0 || i > reviewIndex || (!valid && i !== 0)) return
    warn('')
    focus(id)
    step(i)
    window.scrollTo(0, 0)
  }
  function route(page: string, id?: string) {
    jump(
      steps.findIndex((s) => s.page === page),
      id,
    )
  }
  async function stage(next: Data) {
    try {
      const result = schema.safeParse(next)
      if (!result.success) throw Error('Campo non valido · ' + result.error.issues[0].path.join('.'))
      validate(result.data)
      setDraft(result.data)
      onDirtyChange?.(true)
      warn('')
      return true
    } catch (e) {
      warn((e as Error).message)
      return false
    }
  }
  function cancel() {
    if (dirty && !confirm('Uscire e scartare le modifiche della procedura?')) return
    onDirtyChange?.(false)
    go('home')
  }
  async function commit() {
    if (!valid || busy || !reviewing) return
    if (start !== data)
      return warn('L’archivio è cambiato. Esci e riapri la procedura per caricare i dati aggiornati.')
    wait(true)
    warn('')
    try {
      if (await save({ ...draft, baselineDate: date })) {
        onDirtyChange?.(false)
        props.setMonth(date.slice(0, 7))
        go('home')
      } else warn('Salvataggio non riuscito. La bozza resta disponibile in questa schermata.')
    } finally {
      wait(false)
    }
  }
  const child: Props = {
    ...props,
    data: draft,
    baselineDate: date,
    month,
    setMonth,
    focusAccount,
    page: current.page,
    go: route,
    save: stage,
  }
  return (
    <div className="cf-opening stack">
      <section className="panel cf-opening-guide">
        <div className="between">
          <span className="badge">
            {index === 0 ? 'Preparazione' : 'Passaggio ' + index + ' di ' + reviewIndex}
          </span>
          {index > 0 && (
            <button className="ghost" disabled={busy} onClick={() => jump(0)}>
              Data di riferimento · {pretty(date)} <PencilLine />
            </button>
          )}
        </div>
        <div className="cf-opening-track" role="group" aria-label="Passaggi">
          {steps.slice(1).map((s, i) => (
            <button
              key={s.page}
              aria-current={index === i + 1 ? 'step' : undefined}
              aria-label={'Passaggio ' + (i + 1) + ' · ' + s.title}
              disabled={!valid || busy}
              onClick={() => jump(i + 1)}
            >
              <b>0{i + 1}</b>
              <span>{s.short}</span>
            </button>
          ))}
        </div>
        <h2 aria-live="polite">{current.title}</h2>
        <p>{current.help}</p>
        {index === 0 && (
          <>
            <label>
              Data di riferimento
              <input
                type="date"
                min="1901-01-01"
                max={today()}
                value={date}
                onChange={(e) => {
                  const next = e.target.value
                  setDate(next)
                  if (next) setMonth(next.slice(0, 7))
                  onDirtyChange?.(draft !== start || next !== (start.baselineDate ?? today()))
                }}
              />
            </label>
            {!valid && (
              <p role="alert" className="negative">
                Scegli una data dal 01/01/1901 a oggi.
              </p>
            )}
            <p>
              Puoi saltare le sezioni che non ti servono e tornare qui dalle impostazioni. La data proposta si
              applica ai nuovi elementi. Cambiarla lascia invariate le date già inserite.
            </p>
            {!!established && (
              <div className="alert">
                Parti dall’archivio esistente. Modificare saldi o date può cambiare i risultati passati.
              </div>
            )}
          </>
        )}
        <small>Bozza locale · I dati verranno salvati insieme solo alla conferma finale.</small>
      </section>
      <DraftListOrder data={draft}>
        {index > 0 &&
          !reviewing &&
          (current.page === 'assets' ? (
            <>
              <Operations {...child} section="opening" />
              <Insights {...child} />
            </>
          ) : current.page === 'locks' || current.page === 'rates' ? (
            <Terms key={current.page} {...child} />
          ) : (
            <Finance {...child} />
          ))}
        {reviewing && <Review draft={draft} date={date} jump={jump} />}
      </DraftListOrder>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <div className="cf-opening-actions">
        <button className="ghost" onClick={cancel} disabled={busy}>
          Esci
        </button>
        {index > 0 && (
          <button onClick={() => jump(index - 1)} disabled={busy}>
            <ArrowLeft />
            Indietro
          </button>
        )}
        {reviewing ? (
          <button className="primary" disabled={!valid || busy} onClick={commit}>
            <Check />
            Conferma e salva
          </button>
        ) : (
          <button className="primary" disabled={!valid || busy} onClick={() => jump(index + 1)}>
            {index === 0 ? 'Inizia' : 'Avanti'}
            <ArrowRight />
          </button>
        )}
      </div>
    </div>
  )
}
