import { useState, type FormEvent, type CSSProperties } from 'react'
import { Check, Nfc, CreditCard, Landmark, Pencil, Plus, Scale, Wallet } from 'lucide-react'
import type { Account, Bill, Card, Move, Props } from './types'
import { cents, forecast, money, onDay, shift, today, uid } from './model'
import { Modal, Month } from './ui'
import { CashInput, MoveForm, euro, pretty } from './MoveForm'

const accountTypes = { current: 'Conto corrente', cash: 'Contanti', deposit: 'Conto deposito' }
type WalletProps = Props & { item: Account | Card; close: () => void }
const style = (color?: string) => ({ '--card-color': color ?? '#137f7b' }) as CSSProperties

function WalletEditor({ item, data, save, close }: WalletProps) {
  const [form, setForm] = useState(item)
  const [value, setValue] = useState(euro('limit' in item ? item.limit : item.value))
  const [min, setMin] = useState('min' in item && item.min != null ? euro(item.min) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const patch = (p: Partial<Account & Card>) => setForm({ ...form, ...p })
  const card = 'limit' in form
  const editing = [...data.accounts, ...data.cards].some((a) => a.id === item.id)
  const linked =
    data.moves.some((m) => m.account === item.id || m.to === item.id) ||
    data.cards.some((c) => c.account === item.id)
  async function commit(remove = false) {
    if (remove && !confirm('Eliminare ' + item.name + '?')) return
    const name = form.name.trim()
    if (!remove && (!name || !value || (card && cents(value) <= 0)))
      return setError('Verifica il nome e l’importo.')
    if (
      !remove &&
      linked &&
      editing &&
      'limit' in form &&
      'limit' in item &&
      (form.close !== item.close || form.pay !== item.pay || form.account !== item.account) &&
      !confirm('Questa modifica ricalcola anche gli estratti conto passati. Continuare?')
    )
      return
    const accounts = data.accounts.filter((a) => a.id !== item.id)
    const cards = data.cards.filter((c) => c.id !== item.id)
    if (!remove) {
      if ('limit' in form) cards.push({ ...form, name, limit: cents(value) })
      else accounts.push({ ...form, name, value: cents(value), min: min ? cents(min) : undefined })
    }
    setBusy(true)
    if (await save({ ...data, accounts, cards })) close()
    else setError('Controlla le date dei movimenti e il conto associato.')
    setBusy(false)
  }
  return (
    <Modal
      title={(editing ? 'Modifica ' : card ? 'Nuova ' : 'Nuovo ') + (card ? 'carta' : 'conto')}
      onClose={close}
    >
      <form
        className="fin-stack"
        onSubmit={(e) => {
          e.preventDefault()
          void commit()
        }}
      >
        <div className="fin-fields">
          <label>
            Nome
            <input
              required
              maxLength={60}
              value={form.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder={card ? 'Es. Visa Gold' : 'Es. Conto principale'}
            />
          </label>
          <label>
            Colore
            <input
              type="color"
              value={form.color ?? '#137f7b'}
              onChange={(e) => patch({ color: e.target.value })}
            />
          </label>
          {'limit' in form ? (
            <>
              <label>
                Conto di addebito
                <select required value={form.account} onChange={(e) => patch({ account: e.target.value })}>
                  {data.accounts
                    .filter((a) => !a.archived || a.id === form.account)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Attiva dal
                <input
                  type="date"
                  required
                  min={data.accounts.find((a) => a.id === form.account)?.start}
                  value={form.start}
                  onChange={(e) => patch({ start: e.target.value })}
                />
              </label>
              <label>
                Circuito
                <input
                  value={form.circuit ?? ''}
                  placeholder="Es. Visa"
                  maxLength={32}
                  onChange={(e) => patch({ circuit: e.target.value })}
                />
              </label>
              <label>
                Ultime 4 cifre
                <input
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  value={form.last4 ?? ''}
                  onChange={(e) => patch({ last4: e.target.value || undefined })}
                />
              </label>
              <label>
                Giorno di chiusura
                <input
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={form.close || ''}
                  onChange={(e) => patch({ close: +e.target.value })}
                />
              </label>
              <label>
                Giorno di addebito
                <input
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={form.pay || ''}
                  onChange={(e) => patch({ pay: +e.target.value })}
                />
              </label>
              <div className="fin-wide fin-sub">
                Le spese del giorno di chiusura sono incluse. Addebito{' '}
                {form.pay > form.close ? 'nello stesso mese' : 'il mese successivo'}. Nei mesi brevi si usa
                l’ultimo giorno disponibile.
              </div>
              <label>
                Plafond (€)
                <CashInput value={value} set={setValue} />
              </label>
            </>
          ) : (
            <>
              <label>
                Tipologia
                <select
                  value={form.kind ?? 'current'}
                  onChange={(e) => patch({ kind: e.target.value as Account['kind'] })}
                >
                  {Object.entries(accountTypes).map(([v, n]) => (
                    <option value={v} key={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Banca
                <input value={form.bank ?? ''} onChange={(e) => patch({ bank: e.target.value })} />
              </label>
              <label>
                Saldo iniziale (€)
                <CashInput value={value} set={setValue} negative />
              </label>
              <label>
                Data saldo iniziale
                <input
                  type="date"
                  required
                  value={form.start}
                  onChange={(e) => patch({ start: e.target.value })}
                />
              </label>
              <span className="fin-wide fin-sub">
                Inserisci il saldo di inizio giornata, prima dei movimenti di questa data.
              </span>
              <label>
                Soglia minima (€)
                <CashInput value={min} set={setMin} optional negative placeholder="Facoltativa" />
              </label>
              <label>
                IBAN
                <input
                  value={form.iban ?? ''}
                  placeholder="Facoltativo"
                  maxLength={40}
                  onChange={(e) => patch({ iban: e.target.value.toUpperCase() })}
                />
              </label>
            </>
          )}
          {editing && (
            <label className="fin-check">
              <input
                type="checkbox"
                checked={!!form.archived}
                onChange={(e) => patch({ archived: e.target.checked })}
              />
              Archivia
            </label>
          )}
          {form.archived && (
            <span className="fin-wide fin-sub">
              I movimenti e le ricorrenze esistenti restano nei calcoli.
            </span>
          )}
        </div>
        {error && (
          <div role="alert" className="negative">
            {error}
          </div>
        )}
        <div className="fin-between">
          {editing && !linked ? (
            <button className="danger" type="button" disabled={busy} onClick={() => void commit(true)}>
              Elimina
            </button>
          ) : (
            <button type="button" onClick={close}>
              Annulla
            </button>
          )}
          <button className="primary" disabled={busy}>
            {card ? 'Salva carta' : 'Salva conto'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Reconcile({ item, data, save, close }: WalletProps) {
  const [date, setDate] = useState(today())
  const [value, setValue] = useState('')
  const known = date
    ? (forecast(data, date.slice(0, 7), item.id, true).rows.find((r) => r.date === date)?.total ?? 0)
    : 0
  const diff = cents(value) - known
  async function submit(e: FormEvent) {
    e.preventDefault()
    const move: Move = {
      id: uid(),
      kind: 'adjustment',
      status: 'confirmed',
      start: date,
      name: 'Riconciliazione ' + item.name,
      account: item.id,
      category: '',
      value: diff,
    }
    if (!diff || (await save({ ...data, moves: [...data.moves, move] }))) close()
  }
  return (
    <Modal title={'Riconcilia · ' + item.name} onClose={close}>
      <form className="fin-stack" onSubmit={submit}>
        <label>
          Data
          <input
            type="date"
            value={date}
            min={item.start}
            max={today()}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <span>
          Saldo calcolato a fine giornata <strong className="amount">{money(known)}</strong>
        </span>
        <label>
          Saldo effettivo (€)
          <CashInput negative value={value} set={setValue} />
        </label>
        {Number.isFinite(diff) && (
          <span>
            Rettifica <strong className="amount">{money(diff)}</strong>
          </span>
        )}
        <span className="fin-sub">
          Verifica prima i movimenti mancanti. La rettifica aggiorna il saldo e resta nel registro, senza
          incidere sulle statistiche di spesa.
        </span>
        <button className="primary">{diff === 0 ? 'Saldo verificato' : 'Registra rettifica'}</button>
      </form>
    </Modal>
  )
}

function Statement({ bill, props, close }: { bill: Bill; props: Props; close: () => void }) {
  const { data, save } = props
  const [date, setDate] = useState(bill.date)
  const [paid, setPaid] = useState(bill.paid)
  const [busy, setBusy] = useState(false)
  async function update(e: FormEvent, reset = false) {
    e.preventDefault()
    const payments = { ...data.payments }
    if (reset) delete payments[bill.id]
    else payments[bill.id] = { date, paid }
    setBusy(true)
    if (await save({ ...data, payments })) close()
    setBusy(false)
  }
  return (
    <Modal title={bill.card.name + ' · ' + pretty(bill.close)} onClose={close}>
      <div className="fin-stack">
        <div className="fin-between">
          <span>Totale su {data.accounts.find((a) => a.id === bill.card.account)?.name}</span>
          <strong className="amount">{money(bill.sum)}</strong>
        </div>
        <div className="fin-divider">
          {bill.lines.map(({ date, item, sum }) => (
            <div className="fin-between" key={date + item.id}>
              <span>
                {item.name}
                <br />
                <small className="fin-sub">
                  {pretty(date)} · {item.category}
                  {date > today() || item.status === 'planned' ? ' · Previsto' : ''}
                </small>
              </span>
              <span className="amount">{money(sum)}</span>
            </div>
          ))}
        </div>
        <hr className="fin-rule" />
        <form className="fin-stack" onSubmit={update}>
          <label>
            Data di addebito
            <input
              required
              type="date"
              min={bill.close}
              value={date}
              onChange={(e) => {
                setDate(e.target.value)
                if (e.target.value > today()) setPaid(false)
              }}
            />
          </label>
          {date > today() && <small>Puoi confermare il pagamento a partire dalla data di addebito.</small>}
          <label className="fin-check">
            <input
              type="checkbox"
              disabled={date > today()}
              checked={paid}
              onChange={(e) => setPaid(e.target.checked)}
            />
            Pagato
          </label>
          <span className="fin-sub">
            Di norma l’addebito risulta pagato alla scadenza. Se salvi una modifica, conferma manualmente il
            pagamento dopo l’addebito.
          </span>
          <div className="fin-between">
            {data.payments[bill.id] && (
              <button disabled={busy} type="button" onClick={(e) => void update(e, true)}>
                Ripristina automatismo
              </button>
            )}
            <button className="primary" disabled={busy}>
              Salva addebito
            </button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

export function Wallets(props: Props) {
  const { data, page, month, setMonth, go } = props
  const cards = page === 'cards'
  const [edit, setEdit] = useState<Account | Card>()
  const [check, setCheck] = useState<Account>()
  const [source, setSource] = useState<string>()
  const [bill, setBill] = useState<Bill>()
  const [showArchived, setArchived] = useState(false)
  const now = today()
  const current = forecast(data, now.slice(0, 7), '', true)
  const actual = current.rows.find((r) => r.date === now)!
  const plan = forecast(data, month)
  const next = cards ? forecast(data, shift(month, 1)).bills : []
  const end = onDay(month, 31)
  const firstBank = data.accounts.find((a) => !a.archived)
  const all = cards ? data.cards : data.accounts
  const visible = all.filter((a) => showArchived || !a.archived)
  function create() {
    if (cards && !firstBank) return go('accounts')
    const start = month === now.slice(0, 7) ? now : month + '-01'
    const base = { name: '', id: uid(), start, color: '#137f7b' }
    setEdit(
      cards
        ? {
            ...base,
            close: 31,
            pay: 15,
            start: firstBank!.start > start ? firstBank!.start : start,
            limit: 200000,
            account: firstBank!.id,
          }
        : { ...base, value: 0, kind: 'current' },
    )
  }
  return (
    <div className="fin-stack">
      <div className="fin-between">
        <Month month={month} setMonth={setMonth} />
        <div className="fin-row">
          {all.some((a) => a.archived) && (
            <label className="fin-check">
              <input type="checkbox" checked={showArchived} onChange={(e) => setArchived(e.target.checked)} />
              Mostra archivio
            </label>
          )}
          <button className="primary" onClick={create}>
            <Plus size={16} />
            {cards && firstBank ? 'Nuova carta' : 'Nuovo conto'}
          </button>
        </div>
      </div>
      {!visible.length && (
        <div className="panel fin-stack">
          {cards ? <CreditCard /> : <Wallet />}
          <h2>{cards ? 'Carte di credito' : 'Conti e contanti'}</h2>
          <p className="muted">
            {cards
              ? firstBank
                ? 'Collega una carta al conto di addebito per calcolare gli estratti conto.'
                : 'Aggiungi prima il conto che pagherà gli estratti conto.'
              : 'Aggiungi un conto con il saldo iniziale per iniziare a registrare entrate e uscite.'}
          </p>
        </div>
      )}
      <div className="fin-bank-grid">
        {visible.map((a) => {
          const linked = data.cards.filter((c) => c.account === a.id)
          const events = plan.rows.flatMap((r) => r.events.filter((e) => e.account === a.id))
          const action = (
            <div className="fin-row">
              {!a.archived && (
                <button onClick={() => setSource(a.id)}>
                  <Plus size={15} />
                  Movimento
                </button>
              )}
              {!('limit' in a) && a.start <= now && (
                <button onClick={() => setCheck(a)}>
                  <Scale size={15} />
                  Riconcilia
                </button>
              )}
              <button
                className="icon"
                aria-label={'Modifica ' + a.name}
                title="Modifica"
                onClick={() => setEdit(a)}
              >
                <Pencil size={16} />
              </button>
            </div>
          )
          if ('limit' in a) {
            const outstanding = current.bills
              .filter((b) => b.card.id === a.id && !b.paid)
              .reduce((s, b) => s - b.sum, 0)
            const statements = next
              .filter((b) => b.card.id === a.id && (b.close <= end || b.lines.some((l) => l.date <= end)))
              .reverse()
            const bank = data.accounts.find((c) => c.id === a.account)
            return (
              <section className="panel fin-stack fin-statement" key={a.id}>
                <div className="fin-stack">
                  <div className="fin-personal-card" style={style(a.color)}>
                    <div className="fin-between">
                      <strong className="fin-truncate">{a.name}</strong>
                      <Nfc size={23} />
                    </div>
                    <span className="fin-card-chip" />
                    <div className="fin-between">
                      <span className="fin-four amount">•••• •••• •••• {a.last4 || '••••'}</span>
                      <strong>{a.circuit}</strong>
                    </div>
                  </div>
                  <div className="fin-between">
                    <strong>Plafond utilizzato oggi</strong>
                    <span className={'amount ' + (outstanding > a.limit ? 'negative' : '')}>
                      {money(outstanding)} / {money(a.limit)}
                    </span>
                  </div>
                  <div className="fin-meter">
                    <div
                      style={{
                        width: Math.max(0, Math.min(100, (outstanding / a.limit) * 100)) + '%',
                        background: outstanding > a.limit ? 'var(--red)' : (a.color ?? 'var(--accent)'),
                      }}
                    />
                  </div>
                  <div className="fin-between">
                    <span>Disponibile</span>
                    <strong className="amount">{money(a.limit - outstanding)}</strong>
                  </div>
                  <div className="fin-sub">
                    {bank?.name} · Chiusura il {a.close} · Addebito il {a.pay}
                    {a.archived ? ' · Archiviata' : ''}
                  </div>
                  {action}
                </div>
                <div className="fin-stack">
                  <h3>Estratti conto</h3>
                  {!statements.length && (
                    <span className="muted">Nessun acquisto entro il {pretty(end)}.</span>
                  )}
                  <div className="fin-divider">
                    {statements.map((b) => (
                      <div className="fin-between" key={b.id}>
                        <span>
                          <button className="fin-action" onClick={() => setBill(b)}>
                            Chiusura {pretty(b.close)}
                          </button>
                          <br />
                          <small className="fin-sub">
                            {b.paid ? 'Pagato' : b.close >= now ? 'In formazione' : 'Chiuso'} · Addebito{' '}
                            {pretty(b.date)}
                          </small>
                        </span>
                        <button className="amount" onClick={() => setBill(b)}>
                          {b.paid && <Check size={14} />}
                          {money(b.sum)}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )
          }
          const balance = actual.balances[a.id]
          const low = plan.rows.find(
            (r) => r.date >= a.start && (r.free?.[a.id] ?? r.balances[a.id]) < (a.min ?? 0),
          )
          return (
            <section className="panel fin-stack" key={a.id}>
              <div className="fin-row fin-nowrap">
                <div className="fin-bank-icon" style={style(a.color)}>
                  {a.kind === 'cash' ? <Wallet size={20} /> : <Landmark size={20} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 className="fin-truncate">{a.name}</h3>
                  <span className="fin-sub">
                    {a.bank || accountTypes[a.kind ?? 'current']}
                    {a.archived ? ' · Archiviato' : ''}
                  </span>
                </div>
              </div>
              <div>
                <div className="fin-sub">Saldo attuale</div>
                <strong className="amount fin-money" style={{ fontSize: '1.85em' }}>
                  {money(balance)}
                </strong>
              </div>
              <div className="fin-between">
                <span>Previsto al {pretty(end)}</span>
                <strong className="amount">{money(plan.rows.at(-1)!.balances[a.id])}</strong>
              </div>
              {actual.locked?.[a.id] ? (
                <div className="fin-between">
                  <span>Di cui liberi</span>
                  <strong className="amount">{money(actual.free![a.id])}</strong>
                </div>
              ) : null}
              {a.kind !== 'cash' && (
                <div className="fin-row">
                  <button onClick={() => go('rates', a.id)}>Remunerazione</button>
                  <button onClick={() => go('locks', a.id)}>Vincoli</button>
                </div>
              )}
              {low && (
                <div className="negative">
                  Sotto soglia il {pretty(low.date)} ·{' '}
                  <span className="amount">{money(low.free?.[a.id] ?? low.balances[a.id])}</span>
                </div>
              )}
              {!!linked.length && (
                <span className="fin-sub">Carte · {linked.map((c) => c.name).join(', ')}</span>
              )}
              {action}
              <hr className="fin-rule" />
              <details>
                <summary>Movimenti del mese ({events.length})</summary>
                <div className="fin-divider">
                  {events.map((event, i) => (
                    <div className="fin-between" key={i}>
                      <span>
                        {event.name}
                        <br />
                        <small className="fin-sub">{pretty(event.date)}</small>
                      </span>
                      <strong
                        className={'amount ' + (event.sum > 0 ? 'positive' : event.sum < 0 ? 'negative' : '')}
                      >
                        {money(event.sum || event.yieldEvent?.sum || 0)}
                      </strong>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          )
        })}
      </div>
      {edit && <WalletEditor {...props} item={edit} close={() => setEdit(undefined)} />}
      {check && <Reconcile {...props} item={check} close={() => setCheck(undefined)} />}
      {source && <MoveForm {...props} date={now} source={source} onClose={() => setSource(undefined)} />}
      {bill && <Statement props={props} bill={bill} close={() => setBill(undefined)} />}
    </div>
  )
}
