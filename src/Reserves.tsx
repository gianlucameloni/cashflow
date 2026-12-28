import { useListOrder } from './ListOrderControl'
import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Plus, Pencil, Trash2 } from 'lucide-react'
import { DraftActions, Chart, Modal, AccountNotice, PrivateInput } from './ui'
import { chartText } from './ReportChart'
import { today, money, cents, records, uid, forecast } from './model'
import { pretty } from './MoveForm'
import { defaultSource } from './defaults'
import { sum } from './analytics'
import { fundHistory, fundAt, linkable, validateFunds, fundSchema, type Fund } from './funds'
import { investible } from './simulation'
import type { Data, Props, Account } from './types'
import './reserves.css'

const eur = (n: number) => <b className="amount">{money(n)}</b>
const value = (n?: number) => (n === undefined ? '' : String(n / 100).replace('.', ','))
const input = (label: string, name: string, n?: number, required = true) => (
  <label>
    {label} (€)
    <PrivateInput
      className="amount"
      required={required}
      name={name}
      defaultValue={value(n)}
      placeholder="0,00"
      inputMode="decimal"
    />
  </label>
)
type Goal = Data['goals'][number]
type Edit = { fund?: Fund; goal?: Goal; mode?: 'add' | 'release' | 'use' }

function Funds({ data, save, go, accounts }: Props & { accounts: Account[] }) {
  const now = today()
  const order = useListOrder()
  const funds = data.funds ?? []
  const [editing, edit] = useState<Edit>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [day, changeDay] = useState(now)
  const fund = editing?.fund,
    goal = editing?.goal,
    mode = editing?.mode
  const movements = useMemo(
    () =>
      mode === 'use' && day && fund ? records(data, day, day).filter((e) => linkable(e, fund.account)) : [],
    [data, day, fund, mode],
  )
  const row = forecast(data, now.slice(0, 7), '', true).rows[+now.slice(-2) - 1]
  const name = (key: string) => data.accounts.find((a) => a.id === key)?.name
  const open = (editState?: Edit) => {
    warn('')
    edit(editState)
    changeDay(now)
  }
  async function update(next: Fund[], remove?: Goal) {
    if (busy) return
    warn('')
    const draft = {
      ...data,
      funds: next,
      goals: remove ? data.goals.filter((x) => x.id !== remove.id) : data.goals,
    }
    try {
      if (!fundSchema.array().safeParse(next).success)
        throw Error(
          'Verifica date e importi. Usa un obiettivo positivo e importi con al massimo due decimali.',
        )
      validateFunds(draft)
      wait(true)
      if (await save(draft)) open()
      else warn('Salvataggio non riuscito. Verifica gli avvisi.')
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const replace = (f: Fund) => funds.map((x) => (x.id === f.id ? f : x))
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const field = (k: string) => String(form.get(k) ?? '').trim()
    const n = (k: string) => cents(field(k) || '0')
    if (mode && fund) {
      const movement = movements.find((m) => m.item.id === field('move'))
      const amount = n('amount')
      if (!(amount > 0) || (mode === 'use' && !movement))
        return warn('Indica un importo positivo e verifica la spesa selezionata.')
      const line = {
        date: day,
        value: mode === 'add' ? amount : -amount,
        move: movement?.item.id,
        note: field('note'),
      }
      void update(replace({ ...fund, changes: [...fund.changes, line] }))
      return
    }
    const monthly = n('monthly')
    if (!Number.isFinite(monthly) || monthly < 0) return warn('Verifica l’importo mensile.')
    const next: Fund = {
      id: fund?.id ?? uid(),
      name: field('name'),
      account: field('account'),
      start: field('start'),
      target: n('target'),
      initial: n('initial'),
      deadline: field('deadline') || undefined,
      monthly: monthly
        ? { amount: monthly, start: field('first'), end: field('end') || undefined }
        : undefined,
      changes: fund?.changes ?? [],
    }
    if (monthly && !field('first')) return warn('Scegli la prima data di accantonamento mensile.')
    if (
      goal &&
      !confirm(
        'Sostituire l’obiettivo «' + goal.name + '» con questo fondo? Il saldo del conto rimarrà invariato.',
      )
    )
      return
    if (
      fund &&
      !confirm('Ricalcolare il fondo dalle date indicate? I movimenti bancari rimarranno invariati.')
    )
      return
    void update(fund ? replace(next) : [...funds, next], goal)
  }
  const titles = { add: 'Accantona', release: 'Libera', use: 'Usa per una spesa' }
  return (
    <div className="stack cf-funds">
      <section className="panel stack">
        <div className="between">
          <div>
            <small>Accantonato oggi</small>
            <h2 className="amount">{money(sum(funds, (f) => fundAt(f, now)))}</h2>
          </div>
          <div className="row">
            <button onClick={() => go('capacity')}>
              Liquidità investibile
              <ArrowRight />
            </button>
            <button className="primary" onClick={() => open({})}>
              <Plus />
              Nuovo fondo
            </button>
          </div>
        </div>
        <p>
          Destina parte del saldo a un obiettivo, ad esempio un fondo di emergenza. La somma resta sul conto e
          riduce la liquidità investibile. Solo le spese registrate consumano il budget.
        </p>
        {order('accounts', accounts).map((a) => {
          const protectedAmount = sum(
            funds.filter((f) => f.account === a.id),
            (f) => fundAt(f, now),
          )
          const room = (row.free?.[a.id] ?? row.balances[a.id]) - protectedAmount - Math.max(0, a.min ?? 0)
          return protectedAmount > 0 && room < 0 ? (
            <p className="alert" key={a.id}>
              {a.name} · Mancano {eur(-room)} per coprire i fondi e il saldo minimo.
            </p>
          ) : null
        })}
      </section>
      {!editing && error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!!data.goals.length && (
        <section className="panel stack">
          <h2>Obiettivi disponibili</h2>
          <p>
            Converti un obiettivo per riservare la somma già raccolta su un conto. Gli obiettivi manuali
            restano esclusi dal calcolo fino alla conversione.
          </p>
          {data.goals.map((g) => (
            <div key={g.id} className="between">
              <span>
                {g.name} · {eur(g.saved)}
              </span>
              <button onClick={() => open({ goal: g })}>Converti in fondo</button>
            </div>
          ))}
        </section>
      )}
      <div className="grid2">
        {funds.map((f) => {
          const history = fundHistory(
            f,
            f.changes.reduce((last, c) => (c.date > last ? c.date : last), now),
          )
          const balance = history.findLast((line) => line.date <= now)?.balance ?? 0
          return (
            <section className="panel stack" key={f.id}>
              <div className="between">
                <h2>{f.name}</h2>
                <div className="row">
                  <button
                    className="icon"
                    aria-label={'Modifica ' + f.name}
                    onClick={() => open({ fund: f })}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="icon"
                    aria-label={'Elimina ' + f.name}
                    onClick={() => {
                      if (
                        confirm(
                          'Eliminare il fondo e il suo storico virtuale? Le spese collegate restano in archivio.',
                        )
                      )
                        void update(funds.filter((x) => x.id !== f.id))
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
              <div>
                {name(f.account)} · dal {pretty(f.start)}
                {f.deadline && ' · Obiettivo al ' + pretty(f.deadline)}
              </div>
              <div>
                <div className="between">
                  {eur(balance)}
                  <span>di {eur(f.target)}</span>
                </div>
                <progress aria-label={'Avanzamento ' + f.name} max={f.target} value={balance} />
              </div>
              {f.monthly && (
                <small>
                  {eur(f.monthly.amount)} al mese dal {pretty(f.monthly.start)}
                  {f.monthly.end && ' al ' + pretty(f.monthly.end)}
                </small>
              )}
              <div className="row">
                {(['add', 'release', 'use'] as const).map((m) => (
                  <button key={m} onClick={() => open({ fund: f, mode: m })}>
                    {titles[m]}
                  </button>
                ))}
              </div>
              <details>
                <summary>Storico e impegni del fondo</summary>
                {history
                  .slice()
                  .reverse()
                  .map((line, i) => (
                    <div className="between cf-fund-line" key={i}>
                      <div>
                        {pretty(line.date)} · {line.date > now && 'Previsto · '}{' '}
                        {line.kind === 'initial'
                          ? 'Saldo iniziale'
                          : line.kind === 'monthly'
                            ? 'Mensile'
                            : line.move
                              ? data.moves.find((m) => m.id === line.move)?.name
                              : line.value < 0
                                ? 'Liberato'
                                : 'Accantonato'}
                        {line.note && <small> · {line.note}</small>}
                      </div>
                      <span>
                        {eur(line.value)}{' '}
                        {line.kind === 'manual' && (
                          <button
                            className="icon"
                            aria-label={'Annulla variazione del ' + pretty(line.date)}
                            onClick={() => {
                              if (
                                confirm(
                                  'Annullare questa variazione virtuale? Le spese registrate restano in archivio.',
                                )
                              )
                                void update(
                                  replace({
                                    ...f,
                                    changes: f.changes.filter((_, idx) => idx !== line.index),
                                  }),
                                )
                            }}
                          >
                            <Trash2 />
                          </button>
                        )}
                      </span>
                    </div>
                  ))}
              </details>
            </section>
          )
        })}
      </div>
      {editing && (
        <Modal
          title={mode ? titles[mode] : goal ? 'Converti obiettivo' : fund ? 'Modifica fondo' : 'Nuovo fondo'}
          onClose={() => open()}
        >
          <form className="fin-stack" onSubmit={submit}>
            {mode && fund ? (
              <>
                <p>
                  {fund.name} · {name(fund.account)}
                </p>
                <label>
                  Data
                  <input
                    name="day"
                    type="date"
                    min={fund.start}
                    max={mode === 'use' ? '2199-12-31' : now}
                    required
                    value={day}
                    onChange={(e) => changeDay(e.target.value)}
                  />
                </label>
                {day && <div>Accantonato alla data scelta {eur(fundAt(fund, day))}</div>}
                {mode === 'use' &&
                  (movements.length ? (
                    <label>
                      Spesa registrata
                      <select key={day} name="move" className="amount">
                        {movements.map((e) => (
                          <option key={e.item.id} value={e.item.id}>
                            {e.item.name} · {money(-e.sum)}
                            {e.item.status === 'planned' ? ' · Prevista' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="alert">
                      Nessuna spesa collegabile. Registra prima la spesa sul conto o su una carta associata,
                      oppure cambia data.
                    </p>
                  ))}
                {input(mode === 'use' ? 'Quota della spesa' : 'Importo', 'amount')}
                <label>
                  Nota facoltativa
                  <input name="note" maxLength={500} />
                </label>
                {mode === 'use' && (
                  <p>
                    La quota viene liberata alla data di acquisto. L’addebito segue il normale calendario del
                    conto o della carta.
                  </p>
                )}
              </>
            ) : (
              <>
                <label>
                  Nome del fondo
                  <input
                    name="name"
                    defaultValue={fund?.name ?? goal?.name}
                    required
                    maxLength={500}
                    placeholder="Es. Emergenze"
                  />
                </label>
                <label>
                  Conto
                  <select name="account" defaultValue={fund?.account ?? defaultSource(data, { date: today(), banks: accounts })}>
                    {order('accounts', data.accounts)
                      .filter((a) => accounts.includes(a) || a.id === fund?.account)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="fin-fields">
                  <label>
                    Data iniziale
                    <input name="start" type="date" defaultValue={fund?.start ?? now} required max={now} />
                  </label>
                  <label>
                    Scadenza facoltativa
                    <input name="deadline" type="date" defaultValue={fund?.deadline ?? goal?.date} />
                  </label>
                  {input('Traguardo', 'target', fund?.target ?? goal?.target)}
                  {input('Già accantonato', 'initial', fund?.initial ?? goal?.saved ?? 0)}
                  {input('Quota mensile', 'monthly', fund?.monthly?.amount, false)}
                  <label>
                    Prima quota
                    <input name="first" type="date" defaultValue={fund?.monthly?.start} />
                  </label>
                  <label>
                    Fine facoltativa
                    <input name="end" type="date" defaultValue={fund?.monthly?.end} />
                  </label>
                </div>
                <small>
                  La quota mensile si ferma al traguardo e riprende dopo l’uso del fondo. La scadenza è un
                  promemoria. Indica la fine per interrompere gli accantonamenti.
                </small>
              </>
            )}
            <DraftActions error={error}>
              <button
                type="submit"
                className="primary"
                disabled={busy || (mode === 'use' && !movements.length)}
              >
                {mode ? 'Conferma' : 'Salva fondo'}
              </button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Capacity({ accounts, data, go }: Props & { accounts: Account[] }) {
  const now = today()
  const [days, range] = useState(90)
  const order = useListOrder()
  const [source, choose] = useState(() => defaultSource(data, { date: now, banks: accounts }))
  const [inputMargin, pad] = useState('0')
  const margin = cents(inputMargin)
  const valid = Number.isFinite(margin) && margin >= 0 && margin <= 1e13
  const result = useMemo(
    () => investible(data, now, days, source, valid ? margin : 0),
    [data, now, days, source, valid, margin],
  )
  const { legend, axisLabel, yAxis } = chartText()
  return (
    <div className="stack cf-funds">
      <section className="panel stack">
        <div className="between">
          <div>
            <small>Liquidità potenzialmente investibile oggi</small>
            <h2 className="cf-fund-result amount">{valid ? money(result.amount) : '—'}</h2>
            <small>Previsione fino al {pretty(result.to)}</small>
          </div>
          <button onClick={() => go('funds')}>
            Fondi virtuali
            <ArrowRight />
          </button>
        </div>
        <div className="grid3">
          <label>
            Orizzonte
            <select value={days} onChange={(e) => range(+e.target.value)}>
              {[30, 60, 90, 180, 365].map((n) => (
                <option key={n} value={n}>
                  {n} giorni
                </option>
              ))}
            </select>
          </label>
          <label>
            Conto per i budget residui
            <select value={source} onChange={(e) => choose(e.target.value)}>
              {order('accounts', accounts).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Riserva aggiuntiva (€)
            <PrivateInput
              className="amount"
              inputMode="decimal"
              value={inputMargin}
              onChange={(e) => pad(e.target.value)}
            />
          </label>
        </div>
        {!valid && (
          <p role="alert" className="negative">
            Usa un importo positivo o zero, con due decimali al massimo.
          </p>
        )}
        <p>
          Sommo i margini minimi di ogni conto e sottraggo la riserva aggiuntiva una sola volta. Inserisci
          solo emergenze o altre necessità che non hai già considerato nei fondi o nelle soglie.
        </p>
        {result.deficit > 0 && (
          <div className="alert">
            Alcuni conti scendono sotto la disponibilità richiesta. Prima di investire occorre coprire{' '}
            {eur(result.deficit)} sui conti indicati. La stima tiene già da parte questo importo.
          </div>
        )}
        <div className="grid3 metric-grid">
          <div>
            <small>Liquidità libera oggi</small>
            <div>{eur(sum(result.accounts, (a) => a.opening))}</div>
          </div>
          <div>
            <small>Fondi virtuali oggi</small>
            <div>{eur(sum(result.accounts, (a) => a.points[0].funds))}</div>
          </div>
          <div>
            <small>Budget residui nel periodo</small>
            <div>{eur(result.budget)}</div>
          </div>
        </div>
        <details>
          <summary>Metodo di calcolo</summary>
          <p>
            Considero la liquidità libera dei conti attivi oggi e il punto più basso previsto su ciascuno,
            dopo vincoli, movimenti, PAC, addebiti delle carte, fondi virtuali e soglie. Le spese su carta
            ancora da saldare alla fine del periodo vengono riservate l’ultimo giorno.
          </p>
          <p>
            Distribuisco nel tempo i budget residui sul solo conto scelto, dedotte spese già registrate e
            programmate. I limiti più ampi coprono le sottocategorie e i mesi. Per usare i fondi per spese già
            registrate, collegale nella pagina Fondi virtuali.
          </p>
          <p>
            Escludo le entrate bancarie previste o stimate e gli interessi futuri delle giacenze libere. La
            stima assume che le altre entrate si realizzino e che i conti possano essere riequilibrati in
            tempo.
          </p>
        </details>
      </section>
      <section className="panel stack">
        <h2>Margine giornaliero per conto</h2>
        <Chart
          option={{
            legend,
            yAxis,
            animation: false,
            grid: { left: 4, right: 8, top: 15, bottom: 48, containLabel: true },
            tooltip: { trigger: 'axis', valueFormatter: (x: number) => money(100 * x) },
            xAxis: {
              type: 'category',
              axisLabel,
              data: result.accounts[0].points.map((p) => pretty(p.date)),
            },
            series: result.accounts.map((a) => ({
              type: 'line',
              symbol: 'none',
              name: a.account.name,
              data: a.points.map((p) => p.available / 100),
            })),
          }}
        />
      </section>
      <div className="grid2">
        {result.accounts.map(({ account: a, minimum: p, opening }) => (
          <section className="panel stack" key={a.id}>
            <div className="between">
              <h2>{a.name}</h2>
              <span className={p.available < 0 ? 'negative' : ''}>
                {p.available < 0 ? 'Da coprire ' : 'Margine '}
                {eur(Math.abs(p.available))}
              </span>
            </div>
            <small>Minimo al {pretty(p.date)} · Prima della riserva aggiuntiva</small>
            <div className="between">Saldo libero previsto{eur(p.balance)}</div>
            <div className="between">Soglia del conto{eur(-p.threshold)}</div>
            <div className="between">Fondi virtuali{eur(-p.funds)}</div>
            <div className="between">Budget residui maturati{eur(-p.budget)}</div>
            {!!p.deferred && (
              <div className="between">Carte da saldare oltre il periodo{eur(-p.deferred)}</div>
            )}
            {p.date === now && opening < p.balance - p.budget && (
              <small>Limite della liquidità libera di oggi {eur(opening)}</small>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}

export function Reserves(props: Props) {
  const accounts = props.data.accounts.filter((a) => !a.archived && a.start <= today())
  if (!accounts.length)
    return (
      <section className="panel">
        <AccountNotice onOpen={() => props.go('accounts')}>
          Prima aggiungi un conto attivo con saldo iniziale entro oggi.
        </AccountNotice>
      </section>
    )
  return props.page === 'funds' ? (
    <Funds {...props} accounts={accounts} />
  ) : (
    <Capacity {...props} accounts={accounts} />
  )
}
