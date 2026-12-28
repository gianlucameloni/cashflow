import { useListOrder } from './ListOrderControl'
import { accountSubtitle } from './accountOptions'
import { useState, useMemo } from 'react'
import { AccountNotice, DraftActions } from './ui'
import { CashInput, pretty } from './MoveForm'
import { forecast, money, cents, today } from './model'
import { defaultSource } from './defaults'
import { bankReference } from './reconcile'
import { offsetDays } from './analytics'
import type { Props, Data } from './types'
import './reconcile.css'

function checkBalances(data: Data, date: string) {
  const cache = new Map<string, ReturnType<typeof forecast>['rows']>()
  const balance = (account: string, d: string) => {
    const month = d.slice(0, 7)
    let rows = cache.get(month)
    if (!rows) {
      rows = forecast(data, month, '', true).rows
      cache.set(month, rows)
    }
    return rows[+d.slice(8) - 1]?.balances[account] ?? 0
  }
  const checks = (data.reconciliations ?? [])
    .map((r) => ({ ...r, delta: r.value - balance(r.account, r.date) }))
    .sort((a, b) => b.date.localeCompare(a.date))
  return {
    checks,
    actual: date ? data.accounts.map((a) => ({ id: a.id, balance: balance(a.id, date) })) : [],
  }
}
export function Reconciliation({ data, save, go, focusAccount, statement }: Props) {
  const now = today()
  const order = useListOrder()
  const [selected, select] = useState(statement?.account ?? focusAccount ?? '')
  const [date, day] = useState(statement?.date ?? now)
  const [value, set] = useState(statement?.value ?? '')
  const [message, tell] = useState('')
  const [busy, wait] = useState(false)
  const { checks, actual } = useMemo(
    () => checkBalances(data, date >= '1900-01-01' && date <= now ? date : ''),
    [data, date, now],
  )
  const account =
    data.accounts.find((a) => a.id === selected) ??
    data.accounts.find((a) => a.id === defaultSource(data, { date: now, banks: data.accounts })) ??
    data.accounts[0]
  if (!account)
    return (
      <section className="panel">
        <AccountNotice onOpen={() => go('accounts')}>
          Per confrontare un saldo con il tuo estratto conto aggiungi un conto.
        </AccountNotice>
      </section>
    )
  const known = actual.find((x) => x.id === account.id)?.balance
  const diff = known === undefined ? NaN : cents(value) - known
  const history = checks.filter((c) => c.account === account.id)
  async function record() {
    if (!Number.isFinite(diff) || busy) return
    if (
      history.some((c) => c.date === date) &&
      !confirm('Sostituire il saldo di riferimento per questa data?')
    )
      return
    wait(true)
    try {
      if (await save(bankReference(data, account.id, date, cents(value)))) {
        set('')
        tell('Saldo di riferimento salvato.')
      }
    } finally {
      wait(false)
    }
  }
  return (
    <div className="stack">
      <section className="panel stack">
        <div className="between">
          <h2>Ultima verifica per conto</h2>
          <button onClick={() => go('settings', account.id)}>Importa estratto conto</button>
        </div>
        <p>
          Confronta il saldo contabile di fine giornata della banca con i movimenti confermati. Le differenze
          si aggiornano anche dopo una modifica dello storico.
        </p>
        <div className="grid3">
          {order('accounts', data.accounts).map((a) => {
            const check = checks.find((c) => c.account === a.id)
            return (
              <button
                key={a.id}
                className="verify-balance"
                aria-pressed={a.id === account.id}
                onClick={() => {
                  select(a.id)
                  set('')
                  tell('')
                }}
              >
                <b>{a.name}</b>
                <small>{accountSubtitle(a)}</small>
                {check ? (
                  <>
                    <small>
                      {pretty(check.date)} · <span className="amount">{money(check.value)}</span>
                    </small>
                    <span className={check.delta ? 'negative' : 'positive'}>
                      {check.delta ? (
                        <span className="amount">Scarto {money(check.delta)}</span>
                      ) : check.date < offsetDays(now, -31) ? (
                        'Coincide · da aggiornare'
                      ) : (
                        'Coincide'
                      )}
                    </span>
                  </>
                ) : (
                  <small>Da verificare</small>
                )}
              </button>
            )
          })}
        </div>
      </section>
      <section className="panel stack">
        <h2>Controlla {account.name}</h2>
        {account.start > now ? (
          <p>Il conto sarà attivo dal {pretty(account.start)}.</p>
        ) : (
          <form
            className="fin-stack"
            onSubmit={(e) => {
              e.preventDefault()
              void record()
            }}
          >
            <div className="fin-fields">
              <label>
                Data dell’estratto
                <input
                  type="date"
                  min={account.start}
                  max={now}
                  required
                  value={date}
                  onChange={(e) => {
                    day(e.target.value)
                    tell('')
                  }}
                />
              </label>
              <label>
                Saldo in banca (€)
                <CashInput
                  negative
                  value={value}
                  set={(v) => {
                    set(v)
                    tell('')
                  }}
                />
              </label>
            </div>
            {date >= account.start && known !== undefined && (
              <div className="between">
                <span>Saldo in Cashflow</span>
                <b className="amount">{money(known)}</b>
              </div>
            )}
            {Number.isFinite(diff) && (
              <div className="between">
                <span>Scarto rispetto al registro</span>
                <b className="amount">{money(diff)}</b>
              </div>
            )}
            <small>
              Il riferimento lascia invariati i movimenti e il patrimonio. Se resta uno scarto verifica il
              registro prima di registrare una rettifica in Conti.
            </small>
            <DraftActions pending={!!value}>
              <button className="primary" disabled={busy}>
                Salva confronto
              </button>
              <button
                type="button"
                disabled={known === undefined || date < account.start}
                onClick={() => go('moves', undefined, { account: account.id, date, value })}
              >
                Vedi movimenti
              </button>
            </DraftActions>
            {message && <p role="status">{message}</p>}
          </form>
        )}
      </section>
      {!!history.length && (
        <section className="panel stack">
          <h2>Confronti di {account.name}</h2>
          {history.map((c) => (
            <div key={c.date} className="between">
              <div>
                <b>{pretty(c.date)}</b>
                <small className="amount">
                  {' '}
                  · Banca {money(c.value)} · Scarto {money(c.delta)}
                </small>
              </div>
              <button
                aria-label={'Rimuovi confronto del ' + pretty(c.date)}
                onClick={() =>
                  confirm('Rimuovere il confronto del ' + pretty(c.date) + '?') &&
                  save({
                    ...data,
                    reconciliations: data.reconciliations?.filter(
                      (x) => x.account !== c.account || x.date !== c.date,
                    ),
                  })
                }
              >
                Rimuovi
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
