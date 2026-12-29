import { BrandColor, brandStyle, defaultColor } from './BrandColor'
import { liquidityWarnings, freeAt } from './liquidity'
import { OrderControl, useAccountGrouping, useListOrder } from './ListOrderControl'
import { cardUsage, nextDebits } from './listOrder'
import { accountOptions, accountTypes, accountSubtitle } from './accountOptions'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, Nfc, CreditCard, Landmark, Pencil, Plus, Scale, Wallet } from 'lucide-react'
import type { Account, Bill, Card, Data, Move, Props } from './types'
import {
  billing,
  cardCycle,
  pendingEntries,
  cardAt,
  cents,
  forecast,
  money,
  onDay,
  records,
  shift,
  paymentDate,
  rawForecast,
  today,
  uid,
} from './model'
import { DataTable, Pair, Pairs, useView, ViewToggle, type Column } from './DataTable'
import { DefaultAccount } from './DefaultAccount'
import { bankReference } from './reconcile'
import { firstDebit, updateById, updateCardTerms } from './financeOps'
import { DraftActions, HelpTip, Modal, Month, PrivateInput } from './ui'
import { CashInput, MoveForm, euro, pretty } from './MoveForm'

type WalletProps = Props & { item: Account | Card; close: () => void }

function ChangePreview({
  data,
  original,
  next,
  effective,
}: {
  data: Data
  original: Card
  next: Card
  effective: string
}) {
  const until = onDay(shift(effective.slice(0, 7), 11), 31)
  const purchases = records(
    { ...data, moves: data.moves.filter((m) => m.account === original.id) },
    effective,
    until,
  )
  const end = original.changes?.find((t) => t.start > effective)?.start
  const relevant = purchases.filter((p) => !p.item.automaticStamp && (!end || p.date < end))
  const sample = relevant[0]?.date ?? effective
  const describe = (c: Card) => {
    const terms = cardAt(c, sample)
    const cycle = relevant.length ? cardCycle(c, relevant[0].item, sample) : billing(c, sample)
    const payment = paymentDate(data, c, sample, cycle)
    const stamp = cardAt(c, cycle.close).stamp
    return (
      data.accounts.find((a) => a.id === terms.account)?.name +
      ' · ' +
      pretty(payment) +
      ' · plafond ' +
      money(terms.limit) +
      (stamp
        ? ' · bollo ' + money(stamp.amount) + ' oltre ' + money(stamp.threshold)
        : ' · senza bollo automatico')
    )
  }
  return (
    <div className="fin-wide fin-preview">
      <strong>Anteprima per un acquisto del {pretty(sample)}</strong>
      <div className="amount">Prima · {describe(original)}</div>
      <div className="amount">Dopo · {describe(next)}</div>
      <small>
        {relevant.length} operazioni in archivio dal {pretty(effective)} al {pretty(until)} con queste
        condizioni. {end && 'La versione successiva resta attiva dal ' + pretty(end) + '. '}Gli acquisti
        precedenti mantengono le condizioni originarie. Verifica gli addebiti personalizzati.
      </small>
    </div>
  )
}

function WalletEditor({ item, data, save, close }: WalletProps) {
  const order = useListOrder()
  const original = 'limit' in item ? item : undefined
  const now = today()
  const defaultDate = item.start > now ? item.start : now
  const [scope, setScope] = useState<'today' | 'future' | 'correction'>('today')
  const [effective, setEffective] = useState(defaultDate)
  const [opening, setOpening] = useState(original?.openingDebt ? euro(original.openingDebt) : '')
  const [cycleChoice, setCycleChoice] = useState(original?.openingInCycle)
  const [customDue, setDue] = useState(original?.openingDue)
  const initial = original ? cardAt(original, defaultDate) : item
  const [form, setForm] = useState(initial)
  const initialStamp = 'limit' in initial ? initial.stamp : undefined
  const [stampEnabled, enableStamp] = useState(!!initialStamp)
  const [stampAmount, setStampAmount] = useState(euro(initialStamp?.amount ?? 200))
  const [threshold, setThreshold] = useState(euro(initialStamp?.threshold ?? 7747))
  const stamp = stampEnabled ? { amount: cents(stampAmount), threshold: cents(threshold) } : undefined
  const [value, setValue] = useState(euro('limit' in initial ? initial.limit : initial.value))
  const [min, setMin] = useState('min' in item && item.min != null ? euro(item.min) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const patch = (p: Partial<Account & Card>) => setForm({ ...form, ...p })
  const card = 'limit' in form
  const firstCycle = card && form.start && form.pay && form.close ? billing(form, form.start) : undefined
  const inCycle = cycleChoice ?? (!!firstCycle && now < firstCycle.close)
  const cycle = inCycle ? firstCycle : undefined
  const proposed = card ? (cycle?.pay ?? firstDebit(form.start, form.pay)) : ''
  const due = customDue ?? proposed
  const editing = [...data.accounts, ...data.cards].some((a) => a.id === item.id)
  const hasTerms = [...(data.rates ?? []), ...(data.locks ?? [])].some((t) => t.account === item.id)
  const linked =
    hasTerms ||
    data.duties?.some((t) => t.account === item.id) ||
    data.reconciliations?.some((r) => r.account === item.id) ||
    data.invest?.portfolios.some((p) => p.account === item.id) ||
    data.moves.some((m) => m.account === item.id || m.to === item.id) ||
    data.cards.some((c) => c.account === item.id || c.changes?.some((t) => t.account === item.id)) ||
    !!original?.openingDebt
  const correctStart = scope === 'correction' && effective === item.start
  const baseEditable = !editing || correctStart
  const from = baseEditable ? form.start : effective
  const terms =
    card && original && from
      ? updateCardTerms(
          { ...original, start: form.start },
          {
            start: from,
            account: form.account,
            limit: cents(value),
            close: form.close,
            pay: form.pay,
            stamp,
          },
        )
      : undefined
  const openingAmount = cents(opening)
  const openBill =
    baseEditable &&
    cycle &&
    terms &&
    openingAmount > 0 &&
    Number.isFinite(openingAmount) &&
    due >= cycle.close &&
    (!stamp || (stamp.amount > 0 && stamp.threshold >= 0))
      ? rawForecast(
          {
            ...data,
            invest: undefined,
            moves: data.moves.filter((m) => m.account === terms.id),
            cards: [{ ...terms, openingDebt: openingAmount, openingDue: due, openingInCycle: true }],
          },
          cycle.close.slice(0, 7),
        ).bills.find((b) => b.opening)
      : undefined
  function selectDate(date: string) {
    setEffective(date)
    if (!original || !date) return
    const current = cardAt(original, date)
    setValue(euro(current.limit))
    enableStamp(!!current.stamp)
    setStampAmount(euro(current.stamp?.amount ?? 200))
    setThreshold(euro(current.stamp?.threshold ?? 7747))
    patch({ start: original.start, account: current.account, pay: current.pay, close: current.close })
  }
  async function commit(remove = false) {
    if (remove && !confirm('Eliminare ' + item.name + '?')) return
    const name = form.name.trim()
    if (!remove && (!name || !value || (card && cents(value) <= 0)))
      return setError('Verifica il nome e l’importo.')
    if (!remove && card && original) {
      if (stamp && (!(stamp.amount > 0) || !(stamp.threshold >= 0)))
        return setError('Verifica l’importo del bollo e la soglia.')
      if (!terms || from < form.start) return setError('Verifica la decorrenza delle condizioni.')
      if ((original.changes ?? []).some((t) => t.start <= form.start))
        return setError('La carta deve essere attiva prima della prima variazione.')
      if (baseEditable && opening.trim() && (!Number.isFinite(cents(opening)) || cents(opening) < 0))
        return setError('Inserisci il debito iniziale come importo positivo.')
      if (baseEditable && cents(opening) > 0 && (!due || due < (cycle?.close ?? form.start)))
        return setError('Verifica la scadenza del debito iniziale.')
      if (
        editing &&
        scope === 'correction' &&
        !confirm(
          'Correggere le condizioni dal ' + pretty(from) + '? Verranno ricalcolati gli addebiti interessati.',
        )
      )
        return
    }
    const payments = { ...data.payments }
    let { accounts, cards } = data
    if (remove) {
      if ('limit' in item) cards = updateById(cards, item, true)
      else accounts = updateById(accounts, item, true)
    } else {
      if ('limit' in form && terms) {
        const openingDebt = baseEditable ? cents(opening) || undefined : original?.openingDebt
        const openingDue = baseEditable ? (openingDebt ? due : undefined) : original?.openingDue
        const openingInCycle = baseEditable ? (openingDebt ? inCycle : undefined) : original?.openingInCycle
        if (
          original &&
          (openingDue !== original.openingDue ||
            form.start !== original.start ||
            !!openingInCycle !== !!original.openingInCycle)
        )
          delete payments[original.id + ':' + original.start + ':opening']
        cards = updateById(cards, {
          ...terms,
          name,
          color: form.color,
          last4: form.last4,
          circuit: form.circuit,
          archived: form.archived,
          openingDebt,
          openingDue,
          openingInCycle,
        })
      } else if ('value' in form)
        accounts = updateById(accounts, {
          ...form,
          name,
          value: cents(value),
          min: min ? cents(min) : undefined,
        })
    }
    setBusy(true)
    if (await save({ ...data, accounts, cards, payments })) close()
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
          <BrandColor
            color={form.color}
            hints={[form.name, (card ? form.circuit : form.bank) ?? '']}
            group={card ? 'Carte e pagamenti' : form.kind === 'broker' ? 'Broker' : 'Banche'}
            set={(color) => patch({ color })}
          />
          {'limit' in form ? (
            <>
              {editing && original && (
                <>
                  <label>
                    Decorrenza condizioni
                    <select
                      value={scope}
                      onChange={(e) => {
                        const choice = e.target.value as typeof scope
                        setScope(choice)
                        selectDate(choice === 'correction' ? item.start : defaultDate)
                      }}
                    >
                      <option value="today">{defaultDate === now ? 'Da oggi' : 'Dall’attivazione'}</option>
                      <option value="future">Da una data futura</option>
                      <option value="correction">Correzione storica</option>
                    </select>
                  </label>
                  {scope !== 'today' && (
                    <label>
                      Valide dal
                      <input
                        type="date"
                        required
                        min={scope === 'future' ? defaultDate : item.start}
                        max={scope === 'correction' ? defaultDate : undefined}
                        value={effective}
                        onChange={(e) => selectDate(e.target.value)}
                      />
                    </label>
                  )}
                  <small className="fin-wide">
                    Scegli la decorrenza prima di modificare conto, chiusura, addebito, plafond o bollo. Per
                    correggere il debito iniziale scegli la data di attivazione.
                  </small>
                </>
              )}
              <label>
                Conto di addebito
                <select required value={form.account} onChange={(e) => patch({ account: e.target.value })}>
                  {order('accounts', data.accounts)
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
                  disabled={!baseEditable}
                  min={baseEditable ? data.accounts.find((a) => a.id === form.account)?.start : undefined}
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
                <PrivateInput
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
                <PrivateInput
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
              {baseEditable && (
                <>
                  <label>
                    Debito iniziale (€)
                    <CashInput value={opening} set={setOpening} optional />
                  </label>
                  {cents(opening) > 0 && (
                    <div className="fin-stack">
                      <label>
                        Primo addebito previsto
                        <input
                          required
                          type="date"
                          value={due}
                          min={cycle?.close ?? form.start}
                          onChange={(e) => setDue(e.target.value)}
                        />
                      </label>
                      {customDue !== undefined && proposed ? (
                        <button type="button" onClick={() => setDue(undefined)}>
                          Usa la data proposta · {pretty(proposed)}
                        </button>
                      ) : (
                        <small>Data proposta in base al giorno di addebito. Puoi modificarla.</small>
                      )}
                    </div>
                  )}
                  <div className="fin-wide fin-row fin-nowrap">
                    <label className="fin-check">
                      <input
                        type="checkbox"
                        checked={inCycle}
                        onChange={(e) => setCycleChoice(e.target.checked)}
                      />
                      Estratto ancora aperto
                    </label>
                    <HelpTip label="Debito iniziale">
                      «Estratto ancora aperto» è preselezionato prima della chiusura del primo estratto. Togli
                      la spunta se hai già ricevuto il totale da pagare. Il bollo si attiva separatamente. Il
                      debito iniziale riduce il patrimonio senza consumare il budget del mese.
                    </HelpTip>
                  </div>
                  {openingAmount > 0 && cycle && due < cycle.close && (
                    <small className="fin-wide negative" role="alert">
                      La data di addebito precede la chiusura del {pretty(cycle.close)}. Usa la data proposta
                      o indica un estratto già chiuso.
                    </small>
                  )}
                  <small className="fin-wide">
                    {inCycle &&
                      firstCycle &&
                      'Chiusura del primo estratto il ' + pretty(firstCycle.close) + '. '}
                    {!openingAmount
                      ? 'La scelta vale solo per gli acquisti precedenti all’attivazione ancora da pagare.'
                      : inCycle
                        ? 'Inserisci solo le spese precedenti al monitoraggio, al netto dei rimborsi. Verranno sommate ai movimenti del primo estratto.'
                        : 'Inserisci il totale già dovuto, compreso l’eventuale bollo. I nuovi acquisti vanno in un estratto separato.'}
                  </small>
                </>
              )}
              <div className="fin-wide fin-row fin-nowrap">
                <label className="fin-check">
                  <input
                    type="checkbox"
                    checked={stampEnabled}
                    onChange={(e) => enableStamp(e.target.checked)}
                  />
                  Imposta di bollo sull’estratto conto
                </label>
                <HelpTip label="Bollo della carta">
                  Con la soglia italiana di 77,47 €, un estratto di 77,47 € non genera bollo. Su 80 € il
                  totale diventa 82 € se l’emittente ti addebita 2 €. Controlla le condizioni della tua carta.
                </HelpTip>
              </div>
              {stampEnabled && (
                <>
                  <label>
                    Bollo (€)
                    <CashInput value={stampAmount} set={setStampAmount} />
                  </label>
                  <label>
                    Solo oltre (€)
                    <CashInput value={threshold} set={setThreshold} />
                  </label>
                  <small className="fin-wide">
                    Attiva solo se l’emittente ti addebita il bollo. Alla chiusura si considera il totale a
                    debito al netto dei rimborsi, prima del bollo. Se hai già registrato il bollo,
                    contrassegna il movimento della carta.
                  </small>
                </>
              )}
              {openBill && (
                <div className="fin-wide fin-preview" role="status">
                  <strong>Estratto del {pretty(openBill.close)}</strong>
                  <div>
                    {openBill.sum > 0 ? 'Credito' : 'Addebito'} del {pretty(openBill.date)} ·{' '}
                    <b className="amount">{money(Math.abs(openBill.sum))}</b>
                  </div>
                  <small>
                    Bollo automatico incluso{' '}
                    <span className="amount">
                      {money(Math.abs(openBill.lines.find((l) => l.item.automaticStamp)?.sum ?? 0))}
                    </span>
                  </small>
                </div>
              )}
              {editing &&
              terms &&
              original &&
              from >= form.start &&
              form.close &&
              form.pay &&
              Number.isFinite(cents(value)) ? (
                <ChangePreview data={data} original={original} next={terms} effective={from} />
              ) : null}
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
                {form.kind === 'broker' ? 'Broker' : 'Banca'}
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
              <div className="fin-wide fin-row fin-nowrap">
                <span className="fin-sub">
                  Inserisci il saldo di inizio giornata, prima dei movimenti di questa data.
                  {form.kind !== 'cash' &&
                    ' Somma il denaro libero e quello ancora vincolato. Se il saldo della banca li comprende entrambi, riportalo senza aggiungere altro.'}
                </span>
                {form.kind !== 'cash' && (
                  <HelpTip label="Saldo iniziale">
                    Se hai 3.000 € vincolati e 100 € liberi, inserisci 3.100 €. Registra poi il vincolo di
                    3.000 € senza creare un altro versamento.
                  </HelpTip>
                )}
              </div>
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
              {form.kind !== 'cash' && (
                <fieldset className="fin-wide fin-options">
                  <legend>Caratteristiche del conto</legend>
                  <label className="fin-check">
                    <input
                      type="checkbox"
                      checked={accountOptions(data, form).rates}
                      onChange={(e) => patch({ allowRates: e.target.checked })}
                    />
                    Remunerazione
                  </label>
                  <small className="fin-sub">Il conto riconosce interessi sul saldo libero.</small>
                  <label className="fin-check">
                    <input
                      type="checkbox"
                      checked={accountOptions(data, form).locks}
                      onChange={(e) => patch({ allowLocks: e.target.checked })}
                    />
                    Vincoli
                  </label>
                  <small className="fin-sub">Puoi vincolare una parte del saldo.</small>
                  {hasTerms && (
                    <p className="fin-sub">
                      Se disattivi un’opzione, i tassi e i vincoli già inseriti restano nei calcoli e puoi
                      ancora modificarli.
                    </p>
                  )}
                </fieldset>
              )}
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
        <DraftActions error={error}>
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
        </DraftActions>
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
    if (!Number.isFinite(diff)) return
    const checked = bankReference(data, item.id, date, cents(value))
    if (await save(diff ? { ...checked, moves: [...data.moves, move] } : checked)) close()
  }
  return (
    <Modal title={'Rettifica saldo · ' + item.name} onClose={close}>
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
          Il saldo indicato verrà salvato fra i confronti. Verifica prima i movimenti mancanti. La rettifica
          aggiorna il saldo e resta nel registro, senza incidere sulle statistiche di spesa.
        </span>
        <DraftActions>
          <button className="primary">{diff === 0 ? 'Saldo verificato' : 'Registra rettifica'}</button>
        </DraftActions>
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
          {!!bill.opening && (
            <div className="fin-between">
              Spese iniziali dell’estratto <b className="amount">{money(-bill.opening)}</b>
            </div>
          )}
          {!bill.lines.length && !bill.opening && (
            <p>
              Debito iniziale al {pretty(bill.close)}. Le spese sono anteriori all’apertura dell’archivio.
            </p>
          )}
          {bill.lines.map(({ date, item, sum }) => (
            <div className="fin-between" key={date + item.id}>
              <span>
                {item.name}
                <br />
                <small className="fin-sub">
                  {pretty(date)} · {item.category}
                  {item.automaticStamp && ' · Calcolato alla chiusura'}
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
          <DraftActions>
            {data.payments[bill.id] && (
              <button disabled={busy} type="button" onClick={(e) => void update(e, true)}>
                Ripristina automatismo
              </button>
            )}
            <button className="primary" disabled={busy}>
              Salva addebito
            </button>
          </DraftActions>
        </form>
      </div>
    </Modal>
  )
}

const groupNames = {
  current: 'Conti correnti',
  deposit: 'Conti deposito',
  cash: 'Contanti',
  broker: 'Conti broker',
  pinned: 'In evidenza',
}

// Groups follow the current order, so pinned accounts come first with their own subtotal.
function accountGroups(items: (Account | Card)[], pins?: Set<string>) {
  if (!pins || !items.length || 'limit' in items[0]) return
  const groups = new Map<keyof typeof groupNames, Account[]>()
  for (const a of items) {
    if ('limit' in a) continue
    const key = pins.has(a.id) ? 'pinned' : (a.kind ?? 'current')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(a)
  }
  return groups
}
function GroupTitle({
  name,
  list,
  balances,
}: {
  name: keyof typeof groupNames
  list: Account[]
  balances: Record<string, number>
}) {
  return (
    <>
      <span>
        {groupNames[name]} <span className="badge">{list.length}</span>
      </span>
      <span className="wallet-total">
        Saldo contabile oggi{' '}
        <strong className="amount">{money(list.reduce((sum, a) => sum + (balances[a.id] ?? 0), 0))}</strong>
      </span>
    </>
  )
}

function WalletGrid({
  items,
  balances,
  children,
}: {
  items: (Account | Card)[]
  balances: Record<string, number>
  children: (item: Account | Card) => ReactNode
}) {
  const groups = accountGroups(items, useAccountGrouping())
  if (!groups) return <div className="fin-bank-grid">{items.map((a) => children(a))}</div>
  return (
    <>
      {Array.from(groups, ([key, list]) => (
        <details key={key} className="wallet-group" open>
          <summary>
            <GroupTitle name={key} list={list} balances={balances} />
          </summary>
          <div className="fin-bank-grid">{list.map((a) => children(a))}</div>
        </details>
      ))}
    </>
  )
}

export function Wallets(props: Props) {
  const { data, page, month, setMonth, go } = props
  const cards = page === 'cards'
  const [edit, setEdit] = useState<Account | Card>()
  const [check, setCheck] = useState<Account>()
  const [source, setSource] = useState<string>()
  const [bill, setBill] = useState<Bill>()
  const target = useRef<HTMLElement>(null)
  const [showArchived, setArchived] = useState(() =>
    (cards ? data.cards : data.accounts).some((a) => a.id === props.focusAccount && a.archived),
  )
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const group = target.current?.closest('details')
      if (group) group.open = true
      target.current?.scrollIntoView({ block: 'center' })
      target.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [props.focusAccount])
  const now = today()
  const pending = pendingEntries(data, now)
  const current = forecast(data, now.slice(0, 7), '', true)
  const actual = current.rows.find((r) => r.date === now)!
  const plan = forecast(data, month)
  const next = cards ? forecast(data, shift(month, 1)).bills : []
  const end = onDay(month, 31)
  const firstBank =
    data.accounts.find((a) => !a.archived && (!props.baselineDate || a.start <= props.baselineDate)) ??
    data.accounts.find((a) => !a.archived)
  const order = useListOrder()
  const all = cards ? order('cards', data.cards) : order('accounts', data.accounts)
  const visible = all.filter((a) => showArchived || !a.archived)
  const [view, setView] = useView(cards ? 'cards' : 'accounts')
  const table = view === 'table'
  const listed = visible.filter((a): a is Account => !('limit' in a))
  const listedCards = visible.filter((a): a is Card => 'limit' in a)
  const groups = accountGroups(listed, useAccountGrouping())
  const final = plan.rows.at(-1)!
  const warningsFor = (a: Account) =>
    liquidityWarnings(
      a,
      plan.rows.filter((r) => r.date >= now || end < now),
    )
  const partialStamp = (a: Account) =>
    plan.rows
      .flatMap((r) => r.events)
      .find((e) => e.account === a.id && e.yieldEvent?.stampParts?.some((p) => p.unconfirmed))
  const total = (value: (a: Account) => number) => (
    <span className="amount">{money(listed.reduce((sum, a) => sum + (value(a) ?? 0), 0))}</span>
  )
  const figure = (n: number) => <span className={n < 0 ? 'amount negative' : 'amount'}>{money(n)}</span>
  const columns: Column<Account>[] = [
    {
      key: 'balance',
      label: 'Saldo contabile',
      by: 'balance',
      level: 0,
      num: true,
      cell: (a) => figure(actual.balances[a.id] ?? 0),
      total: total((a) => actual.balances[a.id]),
    },
    {
      key: 'free',
      label: 'Di cui liberi',
      by: 'free',
      level: 2,
      num: true,
      cell: (a) => figure(freeAt(actual, a.id) ?? 0),
      total: total((a) => freeAt(actual, a.id)),
    },
    {
      key: 'final',
      label: 'Previsto al ' + pretty(end),
      level: 2,
      num: true,
      cell: (a) => figure(final.balances[a.id] ?? 0),
      total: total((a) => final.balances[a.id]),
    },
    {
      key: 'alerts',
      label: 'Avvisi',
      level: 1,
      cell: (a) => {
        const warnings = warningsFor(a)
        const text = warnings.some((w) => w.shortfall)
          ? 'Liquidità insufficiente'
          : warnings.length
            ? 'Sotto soglia'
            : partialStamp(a) && 'Bollo da verificare'
        return text ? <span className="badge wallet-alert">{text}</span> : <small>Nessuno</small>
      },
    },
  ]
  const usage = new Map(data.cards.map((c) => [c.id, cardUsage(c.id, pending, current.bills)]))
  const used = (c: Card) => usage.get(c.id)!.outstanding
  const left = (c: Card) => cardAt(c, now).limit - used(c)
  const debits = useMemo(
    () => (cards && table ? nextDebits(data, now) : undefined),
    [cards, table, data, now],
  )
  const cardTotal = (value: (c: Card) => number) => (
    <span className="amount">{money(listedCards.reduce((sum, c) => sum + value(c), 0))}</span>
  )
  const cardColumns: Column<Card>[] = [
    {
      key: 'account',
      label: 'Conto di addebito',
      by: 'account',
      level: 3,
      cell: (c) => data.accounts.find((a) => a.id === cardAt(c, now).account)?.name,
    },
    {
      key: 'used',
      label: 'Utilizzato',
      by: 'used',
      level: 0,
      num: true,
      cell: (c) => <span className={left(c) < 0 ? 'amount negative' : 'amount'}>{money(used(c))}</span>,
      total: cardTotal(used),
    },
    {
      key: 'available',
      label: 'Disponibile',
      by: 'available',
      level: 1,
      num: true,
      cell: (c) => figure(left(c)),
      total: cardTotal(left),
    },
    {
      key: 'limit',
      label: 'Plafond',
      by: 'limit',
      level: 3,
      num: true,
      cell: (c) => <span className="amount">{money(cardAt(c, now).limit)}</span>,
      total: cardTotal((c) => cardAt(c, now).limit),
    },
    {
      key: 'due',
      label: 'Prossimo addebito',
      by: 'due',
      level: 2,
      num: true,
      cell: (c) => {
        const next = debits?.get(c.id)
        if (!next) return '—'
        return (
          <>
            {pretty(next.date)}
            <br />
            <small className="amount">{money(next.sum)}</small>
          </>
        )
      },
    },
  ]
  function create() {
    if (cards && !firstBank) return go('accounts')
    const start = props.baselineDate ?? (month === now.slice(0, 7) ? now : month + '-01')
    const base = { name: '', id: uid(), start, color: defaultColor }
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
  const render = (a: Account | Card, expanded = false) => {
    const subtitle =
      'limit' in a ? '' : [accountSubtitle(a), a.archived && 'Archiviato'].filter(Boolean).join(' · ')
    const linked = data.cards.filter((c) => cardAt(c, now).account === a.id)
    const events = plan.rows.flatMap((r) => r.events.filter((e) => e.account === a.id))
    const editButton = (
      <button className="icon" aria-label={'Modifica ' + a.name} title="Modifica" onClick={() => setEdit(a)}>
        <Pencil size={16} />
      </button>
    )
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
            Rettifica saldo…
          </button>
        )}
        {('limit' in a || expanded) && editButton}
        {!a.archived && !props.baselineDate && <DefaultAccount {...props} item={a} />}
      </div>
    )
    if ('limit' in a) {
      const active = cardAt(a, now)
      const { reserved, outstanding } = usage.get(a.id)!
      const statements = next
        .filter(
          (b) =>
            b.card.id === a.id &&
            ((b.opening && b.card.start <= end) || b.close <= end || b.lines.some((l) => l.date <= end)),
        )
        .reverse()
      const bank = data.accounts.find((c) => c.id === active.account)
      const waiting = !!reserved && (
        <>
          <div className="fin-between">
            <span>Di cui in attesa</span>
            <b className="amount">{money(reserved)}</b>
          </div>
          <div className="fin-between">
            Contabilizzato da pagare <b className="amount">{money(outstanding - reserved)}</b>
          </div>
        </>
      )
      const changes = !!a.changes?.length && (
        <details>
          <summary>Storico e variazioni programmate</summary>
          {[a, ...a.changes].map((t) => (
            <p key={t.start}>
              Dal {pretty(t.start)} · {data.accounts.find((x) => x.id === t.account)?.name} · chiusura{' '}
              {t.close}, addebito {t.pay} ·{' '}
              <span className="amount">
                {money(t.limit)}
                {t.stamp
                  ? ' · bollo ' + money(t.stamp.amount) + ' oltre ' + money(t.stamp.threshold)
                  : ' · senza bollo automatico'}
              </span>
            </p>
          ))}
        </details>
      )
      const bills = (
        <div className="fin-stack">
          <h3>Estratti conto</h3>
          {!statements.length && <span className="muted">Nessun acquisto entro il {pretty(end)}.</span>}
          <div className="fin-divider">
            {statements.map((b) => (
              <div className="fin-between" key={b.id}>
                <span>
                  <button className="fin-action" onClick={() => setBill(b)}>
                    {b.lines.length || b.opening ? 'Chiusura' : 'Debito iniziale'} {pretty(b.close)}
                  </button>
                  <br />
                  <small className="fin-sub">
                    {b.paid
                      ? 'Pagato'
                      : !b.lines.length && !b.opening
                        ? 'Da pagare'
                        : b.close >= now
                          ? 'In formazione'
                          : 'Chiuso'}{' '}
                    · Addebito {pretty(b.date)} · {data.accounts.find((x) => x.id === b.card.account)?.name}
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
      )
      if (expanded)
        return (
          <div className="fin-stack">
            <Pairs>
              <Pair label="Chiusura">Il {active.close} del mese</Pair>
              <Pair label="Addebito">Il {active.pay} del mese</Pair>
              {active.stamp && (
                <Pair label="Bollo sull’estratto conto">
                  <span className="amount">
                    {money(active.stamp.amount)} oltre {money(active.stamp.threshold)}
                  </span>
                </Pair>
              )}
            </Pairs>
            {waiting}
            {changes}
            {action}
            {bills}
          </div>
        )
      return (
        <section
          className="panel fin-stack fin-statement"
          key={a.id}
          tabIndex={-1}
          ref={a.id === props.focusAccount ? target : undefined}
        >
          <div className="fin-stack">
            <div className="fin-personal-card" style={brandStyle(a.color)}>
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
              <span className={'amount ' + (outstanding > active.limit ? 'negative' : '')}>
                {money(outstanding)} / {money(active.limit)}
              </span>
            </div>
            {waiting}
            <div className="fin-meter">
              <div
                style={{
                  width: Math.max(0, Math.min(100, (outstanding / active.limit) * 100)) + '%',
                  background: outstanding > active.limit ? 'var(--red)' : (a.color ?? 'var(--accent)'),
                }}
              />
            </div>
            <div className="fin-between">
              <span>Disponibile</span>
              <strong className="amount">{money(active.limit - outstanding)}</strong>
            </div>
            <div className="fin-sub">
              {bank?.name} · Chiusura il {active.close} · Addebito il {active.pay}
              {active.stamp && (
                <span className="amount">
                  {' '}
                  · Bollo {money(active.stamp.amount)} oltre {money(active.stamp.threshold)}
                </span>
              )}
              {a.archived ? ' · Archiviata' : ''}
            </div>
            {changes}
            {action}
          </div>
          {bills}
        </section>
      )
    }
    const balance = actual.balances[a.id]
    const holds = actual.pending?.[a.id]
    const warnings = warningsFor(a)
    const partial = partialStamp(a)
    const options = accountOptions(data, a)
    const reserved = holds && (
      <>
        <div className="fin-between">
          Saldo contabile <b className="amount">{money(balance)}</b>
        </div>
        <div className="fin-between">
          Uscite in attesa <b className="amount">{money(-holds.outgoing)}</b>
        </div>
        <div className="fin-between">
          Entrate in attesa <b className="amount">{money(holds.incoming)}</b>
        </div>
        <button onClick={() => go('moves', '@pending')}>Tutte le operazioni in attesa</button>
      </>
    )
    const notes = (
      <>
        {freeAt(final, a.id) !== final.balances[a.id] && (
          <div className="fin-between">
            <span>Liquidità libera prevista</span>
            <strong className="amount">{money(freeAt(final, a.id))}</strong>
          </div>
        )}
        {(options.rates || options.locks || data.duties?.some((d) => d.account === a.id)) && (
          <div className="fin-row">
            {(options.rates || data.duties?.some((d) => d.account === a.id)) && (
              <button onClick={() => go('rates', a.id)}>Tassi e costi</button>
            )}
            {options.locks && <button onClick={() => go('locks', a.id)}>Vincoli</button>}
          </div>
        )}
        {partial && (
          <div className="alert">
            Il bollo del {pretty(partial.date)} copre solo parte del periodo. Verifica il primo periodo in
            Tassi e costi.
          </div>
        )}
        {warnings.map((w) => (
          <div key={w.date} className={w.shortfall ? 'alert' : 'negative'}>
            {w.shortfall ? (
              <>
                <strong>Liquidità insufficiente il {pretty(w.date)}</strong>
                <div>
                  Mancano <b className="amount">{money(-w.free)}</b>
                  {w.detail && ' · ' + w.detail}
                </div>
              </>
            ) : (
              <>
                Sotto soglia il {pretty(w.date)} · <span className="amount">{money(w.free)}</span>
              </>
            )}
          </div>
        ))}
        {!!linked.length && <span className="fin-sub">Carte · {linked.map((c) => c.name).join(', ')}</span>}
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
      </>
    )
    if (expanded)
      return (
        <div className="fin-stack">
          {reserved}
          {notes}
        </div>
      )
    return (
      <section
        className="panel fin-stack fin-account"
        key={a.id}
        tabIndex={-1}
        ref={a.id === props.focusAccount ? target : undefined}
      >
        <div className="fin-row fin-nowrap">
          <div className="fin-bank-icon" style={brandStyle(a.color)}>
            {a.kind === 'cash' ? <Wallet size={20} /> : <Landmark size={20} />}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="fin-row fin-nowrap fin-tight fin-account-title">
              <h3 className="fin-truncate" title={a.name}>
                {a.name}
              </h3>
              {editButton}
            </div>
            {subtitle && <span className="fin-sub">{subtitle}</span>}
          </div>
        </div>
        <div>
          <div className="fin-sub fin-balance-label">
            {a.kind === 'broker' ? (
              <>
                {holds ? 'Liquidità disponibile stimata presso il broker' : 'Liquidità presso il broker'}
                <HelpTip label="Liquidità presso il broker">
                  Qui vedi il denaro sul conto del broker. In Portafogli trovi anche il valore dei titoli. Nel
                  patrimonio la liquidità è conteggiata una sola volta.
                </HelpTip>
              </>
            ) : holds ? (
              'Disponibile stimato'
            ) : (
              'Saldo attuale'
            )}
          </div>
          <strong className="amount fin-money" style={{ fontSize: '1.85em' }}>
            {money(holds ? actual.free![a.id] : balance)}
          </strong>
        </div>
        {reserved}
        {actual.locked?.[a.id] && !holds ? (
          <div className="fin-between">
            <span>Di cui liberi</span>
            <strong className="amount">{money(actual.free![a.id])}</strong>
          </div>
        ) : null}
        <div className="fin-between">
          <span>Previsto al {pretty(end)}</span>
          <strong className="amount">{money(final.balances[a.id])}</strong>
        </div>
        {notes}
      </section>
    )
  }
  return (
    <div className="fin-stack">
      <div className="fin-between">
        <Month month={month} setMonth={setMonth} />
        <div className="fin-row">
          <OrderControl group={cards ? 'cards' : 'accounts'} items={cards ? data.cards : data.accounts} />
          {!!visible.length && <ViewToggle view={view} change={setView} />}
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
      {table && cards ? (
        !!listedCards.length && (
          <section className="panel table-panel">
            <DataTable
              label="Carte di credito"
              group="cards"
              name="Carta"
              sub={(c) => (
                <small>
                  {c.circuit}
                  {c.last4 && <span className="amount"> •••• {c.last4}</span>}
                  {c.archived && ' · Archiviata'}
                </small>
              )}
              columns={cardColumns}
              rows={listedCards}
              footer="Totale"
              details={(c) => render(c, true)}
              focusId={props.focusAccount}
              focusRef={target}
            />
          </section>
        )
      ) : table ? (
        !!listed.length && (
          <section className="panel table-panel">
            <DataTable
              label="Conti"
              group="accounts"
              name="Conto"
              sub={(a) => (
                <small>{[accountSubtitle(a), a.archived && 'Archiviato'].filter(Boolean).join(' · ')}</small>
              )}
              columns={columns}
              rows={listed}
              groups={
                groups &&
                Array.from(groups, ([key, list]) => ({
                  key,
                  title: (
                    <div className="fin-between">
                      <GroupTitle name={key} list={list} balances={actual.balances} />
                    </div>
                  ),
                  rows: list,
                }))
              }
              footer="Totale"
              details={(a) => render(a, true)}
              focusId={props.focusAccount}
              focusRef={target}
            />
          </section>
        )
      ) : (
        <WalletGrid items={visible} balances={actual.balances}>
          {render}
        </WalletGrid>
      )}
      {edit && <WalletEditor {...props} item={edit} close={() => setEdit(undefined)} />}
      {check && <Reconcile {...props} item={check} close={() => setCheck(undefined)} />}
      {source && (
        <MoveForm
          {...props}
          date={props.baselineDate ?? now}
          source={source}
          onClose={() => setSource(undefined)}
        />
      )}
      {bill && <Statement props={props} bill={bill} close={() => setBill(undefined)} />}
    </div>
  )
}
