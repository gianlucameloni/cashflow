import { useListOrder } from './ListOrderControl'
import { freeAt } from './liquidity'
import { StampDetails } from './StampDetails'
import { cashStart, observedFrom } from './monitoring'
import { useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CreditCard,
  CalendarDays,
  ArrowRightLeft,
  Landmark,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react'
import { AccountNotice, Month, labelDate, PrivateInput } from './ui'
import { defaultSource } from './defaults'
import { bookingDate, stateAt } from './posting'
import { MoveForm, statusNames } from './MoveForm'
import { timeline, Trend, Warning } from './Dashboard'
import { offsetDays } from './analytics'
import { today, money, forecast, local, cents, uid, onDay } from './model'
import type { Props, Move, Row } from './types'
export function Calendar(props: Props & { date: string; setDate: (d: string) => void }) {
  const order = useListOrder()
  const { data, month, setMonth, date, setDate, page } = props
  const [mode, view] = useState('Mese'),
    [account, filter] = useState(''),
    [edit, form] = useState<{ move?: Move; date: string }>()
  const [cardId, cardFilter] = useState(''),
    [type, kindFilter] = useState('')
  const calendar = useRef<HTMLDivElement>(null)
  const [filters, showFilters] = useState(false)
  const active = [account, cardId, type].filter(Boolean).length
  const now = today()
  const selected = date.startsWith(month) ? date : onDay(month, +date.slice(-2))
  const { rows, income, expense } = forecast(data, month, account)
  function visible(r: Row): Row {
    const match = (n: number, kind?: string) =>
      !type ||
      (type === 'transfer'
        ? kind === 'transfer'
        : kind !== 'transfer' && (type === 'expense' ? n < 0 : n > 0))
    return {
      ...r,
      events: r.events.filter(
        (e) => (!cardId || e.bill?.card.id === cardId) && match(e.sum, e.entry?.item.kind),
      ),
      reservations: r.reservations?.filter((p) => !cardId && match(p.sum, p.item.kind)),
      purchases: r.purchases.filter((p) => (!cardId || p.card?.id === cardId) && match(p.sum)),
    }
  }
  const since = cashStart(data, account)
  const day = visible(rows[+selected.slice(-2) - 1])
  const monday = offsetDays(selected, -((local(selected).getDay() + 6) % 7))
  const list = (mode === 'Settimana' ? timeline(data, monday, offsetDays(monday, 6), account) : rows).map(
    visible,
  )
  function select(d: string) {
    setMonth(d.slice(0, 7))
    setDate(d)
  }
  const cards = order('cards', data.cards).filter(
    (c) => !account || c.account === account || c.changes?.some((t) => t.account === account),
  )
  const picker = (
    <select
      disabled={!data.accounts.length}
      value={account}
      onChange={(e) => {
        filter(e.target.value)
        cardFilter('')
      }}
      aria-label="Conto corrente"
    >
      <option value="">{data.accounts.length ? 'Tutti i conti' : 'Nessun conto'}</option>
      {order('accounts', data.accounts).map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  )
  if (page === 'forecast') return <Simulation {...props} account={account} picker={picker} />
  function accountIcon(id: string, item?: Move) {
    if (item?.to) return <ArrowRightLeft aria-hidden="true" />
    return data.accounts.find((a) => a.id === id)?.kind === 'cash' ? (
      <Wallet aria-hidden="true" />
    ) : (
      <Landmark aria-hidden="true" />
    )
  }
  function detail(r: Row) {
    return (
      <section className="panel stack" tabIndex={-1} key={r.date}>
        <div className="between">
          <h2 className="cap">{labelDate(r.date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <button
            className="icon"
            aria-label="Aggiungi in questa data"
            onClick={() => form({ date: r.date })}
          >
            <Plus />
          </button>
        </div>
        {mode === 'Mese' && (
          <button
            className="mobile return-month"
            onClick={() => {
              const selectedDay = calendar.current?.querySelector<HTMLButtonElement>('.selected')
              selectedDay?.focus({ preventScroll: true })
              selectedDay?.scrollIntoView({ block: 'center' })
            }}
          >
            Torna al mese
          </button>
        )}
        {!r.events.length && !r.purchases.length && !r.reservations?.length && (
          <p>Nessun movimento previsto.</p>
        )}
        {(r.events.length > 0 || r.purchases.length > 0 || !!r.reservations?.length) && (
          <div className="day-rows">
            {r.reservations?.map((p) => (
              <button
                className="lineitem"
                key={p.item.id}
                onClick={() => (p.item.investId ? props.go('trades') : form({ date: p.date, move: p.item }))}
              >
                {accountIcon(p.account, p.item)}
                <span>
                  {p.item.name}
                  <small>
                    {data.accounts.find((a) => a.id === p.item.account)?.name} · Operazione del giorno ·{' '}
                    {statusNames[stateAt(p.item, p.date, now)]}
                  </small>
                  <small>
                    {bookingDate(p.item, p.date)
                      ? 'Data contabile ' + labelDate(bookingDate(p.item, p.date)!)
                      : 'In attesa di conferma'}
                  </small>
                </span>
                <b className="amount">{money(p.sum)}</b>
              </button>
            ))}
            {r.events.map((e, i) => (
              <div key={i}>
                <button
                  className="lineitem"
                  onClick={() =>
                    e.yieldEvent
                      ? props.go(e.sum ? 'interest' : 'maturities')
                      : e.bill
                        ? props.go('cards')
                        : e.entry?.item.investId
                          ? props.go(e.entry.item.frequency ? 'plans' : 'trades')
                          : form({ date: e.entry?.date ?? e.date, move: e.entry?.item })
                  }
                >
                  {accountIcon(e.account, e.entry?.item)}
                  <span>
                    {e.name}
                    <small>
                      {data.accounts.find((a) => a.id === e.account)?.name} ·{' '}
                      {e.yieldEvent
                        ? e.sum
                          ? 'Stima'
                          : 'Capitale'
                        : e.bill
                          ? e.bill.paid
                            ? 'Pagato'
                            : 'Previsto'
                          : e.entry
                            ? statusNames[stateAt(e.entry.item, e.entry.date, now)]
                            : 'Previsto'}
                    </small>
                  </span>
                  <b className={'amount ' + (e.sum < 0 ? 'negative' : 'positive')}>
                    {money(e.sum || e.yieldEvent?.sum || 0)}
                  </b>
                </button>
                {e.yieldEvent && (
                  <StampDetails event={e.yieldEvent} review={() => props.go('rates', e.account)} />
                )}
                {e.bill && (e.bill.lines.length > 0 || e.bill.opening) && (
                  <details>
                    <summary>
                      Estratto conto{!e.bill.opening && ' · ' + e.bill.lines.length + ' operazioni'}
                      {e.bill.lines
                        .filter((l) => l.item.automaticStamp)
                        .map((l) => (
                          <span key={l.item.id}>
                            {' '}
                            · Bollo incluso <b className="amount">{money(-l.sum)}</b>
                          </span>
                        ))}
                    </summary>
                    {!!e.bill.opening && (
                      <div className="between">
                        Spese iniziali dell’estratto <b className="amount">{money(-e.bill.opening)}</b>
                      </div>
                    )}
                    {e.bill.lines.map((l) => (
                      <button
                        className="lineitem"
                        key={l.item.id + l.date}
                        onClick={() =>
                          l.item.automaticStamp
                            ? props.go('cards', l.item.account)
                            : form({ move: l.item, date: l.date })
                        }
                      >
                        <span>
                          {labelDate(l.date)} · {l.item.name}
                        </span>
                        <b className="amount">{money(l.sum)}</b>
                      </button>
                    ))}
                  </details>
                )}
              </div>
            ))}
            {r.purchases.map((p) => (
              <button
                key={p.item.id}
                className="lineitem"
                onClick={() =>
                  p.item.automaticStamp
                    ? props.go('cards', p.item.account)
                    : form({ move: p.item, date: r.date })
                }
              >
                <CreditCard aria-hidden="true" />
                <span>
                  {p.item.name}
                  <small>
                    {p.card?.name} · {statusNames[stateAt(p.item, p.date, now)]} ·{' '}
                    {bookingDate(p.item, p.date) ? 'Addebito ' + labelDate(p.pay!) : 'Estratto da definire'}
                  </small>
                </span>
                <b className="amount">{money(p.sum)}</b>
              </button>
            ))}
          </div>
        )}
        {since && r.date < since ? (
          <p>Monitoraggio dal {labelDate(since, { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
        ) : (
          <div className="stack separated">
            {!!r.transit && (
              <div className="fin-between">
                In transito <b className="amount">{money(r.transit)}</b>
              </div>
            )}
            <strong>Saldi previsti a fine giornata</strong>
            {order('accounts', data.accounts)
              .filter((a) => a.start <= r.date && r.balances[a.id] !== undefined)
              .map(({ id, name }) => (
                <div key={id} className="between muted daily-balance">
                  {name}
                  <b className="amount">{money(r.balances[id])}</b>
                  {(r.pending?.[id] || !!r.locked?.[id]) && (
                    <small>
                      Liberi <b className="amount">{money(freeAt(r, id))}</b>
                    </small>
                  )}
                  {freeAt(r, id) < 0 && (
                    <div className="alert">
                      Liquidità insufficiente · Mancano <b className="amount">{money(-freeAt(r, id))}</b>
                    </div>
                  )}
                </div>
              ))}
            {r.available !== undefined && r.available !== r.total && (
              <div className="between">
                <b>Disponibile</b>
                <strong className="amount">{money(r.available)}</strong>
              </div>
            )}
            <div className="between">
              <b>Totale</b>
              <strong className="amount">{money(r.total)}</strong>
            </div>
          </div>
        )}
      </section>
    )
  }
  return (
    <div className="stack">
      {!data.accounts.length && (
        <AccountNotice onOpen={() => props.go('accounts')}>
          Aggiungi un conto per pianificare i movimenti e vedere i saldi giornalieri.
        </AccountNotice>
      )}
      <div className="between">
        <div className="row">
          <Month month={month} setMonth={setMonth} />
          <button onClick={() => select(now)}>Oggi</button>
        </div>
        <div className="row">
          {['Mese', 'Settimana', 'Agenda'].map((m) => (
            <button key={m} className={m === mode ? 'primary' : ''} onClick={() => view(m)}>
              {m}
            </button>
          ))}
          <button className="filter-toggle" aria-expanded={filters} onClick={() => showFilters(!filters)}>
            <SlidersHorizontal />
            Filtri{active > 0 && ' (' + active + ')'}
          </button>
        </div>
      </div>
      {!!data.accounts.length && !cards.length && (
        <small className={filters ? undefined : 'filters-closed'}>
          Per filtrare per carta, collega una carta al conto in Carte di credito.
        </small>
      )}
      <div className={'row calendar-filters' + (filters ? '' : ' filters-closed')}>
        {picker}
        <select
          disabled={!cards.length}
          aria-label="Carta"
          value={cardId}
          onChange={(e) => cardFilter(e.target.value)}
        >
          <option value="">{cards.length ? 'Tutte le carte' : 'Nessuna carta collegata'}</option>
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label="Tipo di movimento" value={type} onChange={(e) => kindFilter(e.target.value)}>
          <option value="">Tutti i movimenti</option>
          <option value="expense">Uscite</option>
          <option value="income">Entrate</option>
          <option value="transfer">Giroconti</option>
        </select>
        {(cardId || type) && (
          <small>
            I filtri cambiano le operazioni visibili. I saldi e i totali comprendono tutti i movimenti dei
            conti selezionati.
          </small>
        )}
      </div>
      <Warning data={data} rows={rows.filter((r) => r.date >= now)} />
      <div className="grid3 calendar-summary">
        {[
          ['Entrate', income],
          ['Uscite', expense],
          ['Saldo a fine mese', rows.at(-1)!.total],
        ].map(([label, n]) => (
          <div key={label} className="panel between">
            {label}
            <b className="amount">{since && rows.at(-1)!.date < since ? '—' : money(+n)}</b>
          </div>
        ))}
      </div>
      {mode !== 'Mese' ? (
        <>
          {mode === 'Settimana' && (
            <div className="row">
              <button onClick={() => select(offsetDays(selected, -7))}>
                <ChevronLeft />
                Precedente
              </button>
              <button onClick={() => select(offsetDays(selected, 7))}>
                Successiva
                <ChevronRight />
              </button>
            </div>
          )}
          {list.some(
            (r) => mode === 'Settimana' || r.events.length || r.purchases.length || r.reservations?.length,
          ) ? (
            list
              .filter(
                (r) =>
                  mode === 'Settimana' || r.events.length || r.purchases.length || r.reservations?.length,
              )
              .map(detail)
          ) : (
            <p>Nessuna operazione nel mese.</p>
          )}
        </>
      ) : (
        <div className="calendar" ref={calendar}>
          <div className="panel monthgrid">
            {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map((d) => (
              <b className="muted" key={d}>
                {d}
              </b>
            ))}
            {list.map((r, i) => {
              const short = data.accounts.some((a) => !a.archived && a.start <= r.date && freeAt(r, a.id) < 0)
              const net = r.events.reduce((s, e) => s + e.sum, 0)
              const cash = r.events.filter((e) => e.sum !== 0)
              const transferOnly = !net && cash.length > 0 && cash.every((e) => e.entry?.item.to)
              return (
                <button
                  key={r.date}
                  aria-label={r.date}
                  style={i === 0 ? { gridColumnStart: ((local(r.date).getDay() + 6) % 7) + 1 } : undefined}
                  className={r.date === selected ? 'selected' : ''}
                  aria-pressed={r.date === selected}
                  aria-description={[
                    short ? 'Liquidità insufficiente' : '',
                    net < 0
                      ? 'Uscite nette'
                      : net > 0
                        ? 'Entrate nette'
                        : transferOnly
                          ? 'Giroconto'
                          : r.events.length
                            ? 'Movimenti'
                            : '',
                    r.purchases.length ? 'Acquisti con carta' : '',
                    r.reservations?.length ? 'Contabilizzazione separata' : '',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  onClick={() => {
                    select(r.date)
                    if (matchMedia('(max-width: 960px)').matches)
                      requestAnimationFrame(() => {
                        const panel = calendar.current?.querySelector('section')
                        panel?.focus({ preventScroll: true })
                        panel?.scrollIntoView({ block: 'start' })
                      })
                  }}
                >
                  <span className={r.date === now ? 'today' : ''}>{i + 1}</span>
                  {short && (
                    <span className="daily-shortfall" title="Liquidità insufficiente">
                      !
                    </span>
                  )}
                  {r.events.some((e) => e.yieldEvent && !e.sum) && (
                    <span className="badge" title="Vincolo">
                      V
                    </span>
                  )}
                  {transferOnly ? (
                    <span className="day-transfer" title="Giroconto">
                      <ArrowRightLeft />
                    </span>
                  ) : (
                    cash.length > 0 && (
                      <b
                        data-sign={net < 0 ? '−' : net > 0 ? '+' : '='}
                        className={'amount ' + (net < 0 ? 'negative' : net > 0 ? 'positive' : 'muted')}
                      >
                        {net > 0 ? '+' : ''}
                        {money(net)}
                      </b>
                    )
                  )}
                  {!!r.reservations?.length && (
                    <span className="badge" title="Contabilizzazione separata">
                      ◷
                    </span>
                  )}
                  {!!r.purchases.length && <CreditCard size={14} />}
                  <small className="amount">{since && r.date < since ? '—' : money(r.total)}</small>
                </button>
              )
            })}
          </div>
          {detail(day)}
        </div>
      )}
      {edit && (
        <MoveForm
          {...props}
          {...edit}
          source={edit.move?.account || cardId || account || undefined}
          onClose={() => form(undefined)}
        />
      )}
    </div>
  )
}
function Simulation({ account, picker, data, go }: Props & { account: string; picker: React.ReactNode }) {
  const order = useListOrder()
  const [range, horizon] = useState(90),
    [source, choose] = useState(() => defaultSource(data, { use: 'expense', date: today() })),
    [value, change] = useState(''),
    [date, set] = useState(today())
  const end = offsetDays(today(), range)
  const from = observedFrom(today(), cashStart(data, account))
  const rows = timeline(data, from, end, account)
  const instrument = [...data.accounts, ...data.cards].find((a) => a.id === source)
  const valid = !!instrument && date >= instrument.start && date >= today() && date <= end && cents(value) > 0
  const sim: Move = {
    id: uid(),
    name: 'Simulazione',
    account: source,
    value: -cents(value),
    start: date,
    category: 'Altro',
  }
  const alt = valid ? timeline({ ...data, moves: [...data.moves, sim] }, from, end, account) : undefined
  const first = alt?.find((r, i) => r.total !== rows[i].total)
  return (
    <div className="stack">
      {!instrument && (
        <AccountNotice onOpen={() => go('accounts')}>
          Aggiungi un conto per vedere le previsioni e simulare una spesa.
        </AccountNotice>
      )}
      <div className="between">
        {picker}
        <div className="row">
          {[30, 90, 180, 365].map((n) => (
            <button key={n} className={range === n ? 'primary' : ''} onClick={() => horizon(n)}>
              {n} giorni
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <section className="panel stack">
          <div className="between">
            <h2>Liquidità prevista</h2>
            <b className="amount">{money(rows.at(-1)!.total)}</b>
          </div>
          {rows.some((r) => r.available !== undefined && r.available !== r.total) && (
            <div className="between">
              <span>Liquidità libera a fine periodo</span>
              <strong className="amount">{money(rows.at(-1)!.available ?? rows.at(-1)!.total)}</strong>
            </div>
          )}
          <Trend rows={rows} alternative={alt} />
          <div className="row">
            <CalendarDays />
            Al {labelDate(end)} · tratteggio viola per la previsione{alt && ', arancione per la simulazione'}
          </div>
        </section>
      ) : (
        <p>Il monitoraggio inizia dopo il periodo selezionato.</p>
      )}
      <section className="panel stack">
        <h2>Simula una spesa</h2>
        <p>La simulazione è temporanea. Nessun movimento verrà registrato.</p>
        <fieldset className="grid3" disabled={!instrument}>
          <label>
            Importo (€)
            <PrivateInput
              inputMode="decimal"
              placeholder="0,00"
              value={value}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <label>
            Strumento
            <select value={source} onChange={(e) => choose(e.target.value)}>
              {!instrument && <option value="">Nessun conto disponibile</option>}
              {[...order('accounts', data.accounts), ...order('cards', data.cards)].map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Data
            <input type="date" min={today()} max={end} value={date} onChange={(e) => set(e.target.value)} />
          </label>
        </fieldset>
        {value &&
          (alt ? (
            first ? (
              <div className="between">
                Addebito il {labelDate(first.date)} · saldo finale simulato{' '}
                <b className="amount">{money(alt.at(-1)!.total)}</b>
              </div>
            ) : (
              <p>Nessun effetto nel periodo e sui conti selezionati.</p>
            )
          ) : (
            <p>Controlla strumento, data e importo.</p>
          ))}
      </section>
      <Warning rows={alt ?? rows} data={data} />
    </div>
  )
}
