import { useMemo, useState } from 'react'
import { LockKeyhole, LockOpen } from 'lucide-react'
import { closing, lastClosed } from './closing'
import { pendingEntries, onDay, money, shift, today } from './model'
import { sum } from './analytics'
import type { Closing, Data, Props } from './types'
import { labelDate, Modal } from './ui'

const label = (m: string) => labelDate(m + '-01', { month: 'long', year: 'numeric' })
const cash = (c: Closing) => sum(c.balances, (b) => b.value)
const amounts: [string, (c: Closing) => number][] = [
  ['Liquidità totale', cash],
  ['Di cui vincolata', (c) => c.locked],
  ['Debiti carte', (c) => c.cardDebt],
  ['Interessi netti da incassare', (c) => c.accrued],
  ['Entrate del mese', (c) => c.income],
  ['Spese del mese', (c) => c.spending],
  ['Patrimonio netto', (c) => c.net],
]

function Totals({ item, after }: { item: Closing; after?: Closing }) {
  return (
    <div className="closing-totals">
      {amounts.map(([name, get]) => (
        <div key={name} className="between">
          <span>{name}</span>
          <strong className="amount">
            {money(get(item))}
            {after && get(item) !== get(after) && <> → {money(get(after))}</>}
          </strong>
        </div>
      ))}
    </div>
  )
}

export function BlockedChange({ before, after, close }: { before: Data; after: Data; close: () => void }) {
  const closed = before.closings!
  const [index, select] = useState(closed.length - 1)
  const item = closed[index]
  const preview = useMemo(() => closing(after, item.month), [after, item])
  return (
    <Modal title="Periodo consolidato" onClose={close}>
      <div className="stack">
        <p>
          La modifica riguarda lo storico protetto fino a {label(lastClosed(before))}. Nessun dato è stato
          salvato.
        </p>
        {closed.length > 1 ? (
          <label>
            Chiusura da confrontare
            <select value={index} onChange={(e) => select(+e.target.value)}>
              {closed.map((c, i) => (
                <option key={c.month} value={i}>
                  {label(c.month)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <h3 className="cap">{label(item.month)}</h3>
        )}
        <p>
          La freccia indica il nuovo valore stimato. Anche a parità di totali, i dettagli del periodo restano
          protetti.
        </p>
        <Totals item={item} after={preview} />
        <p>
          Usa una decorrenza successiva o vai in Periodi, riapri le chiusure interessate e ripeti la modifica.
        </p>
        <button onClick={close}>Torna alla modifica</button>
      </div>
    </Modal>
  )
}

export function Periods({ data, save, go }: Props) {
  const closed = data.closings ?? []
  const last = lastClosed(data)
  const max = shift(today().slice(0, 7), -1)
  const first = [
    ...data.accounts.map((a) => a.start),
    ...data.assets.flatMap((a) => a.history.map((h) => h.date)),
  ]
    .sort()[0]
    ?.slice(0, 7)
  const min = last ? shift(last, 1) : first
  const [month, choose] = useState(max)
  const [busy, wait] = useState(false)
  const [action, ask] = useState<{ item: Closing; reopen: boolean }>()
  const valid = !!min && month >= min && month <= max && /^\d{4}-(0[1-9]|1[012])$/.test(month)
  const pending = valid ? pendingEntries(data, onDay(month, 31), today()).length : 0
  const item = useMemo(() => (valid ? closing(data, month) : undefined), [valid, data, month])
  async function commit() {
    if (!action || busy) return
    wait(true)
    try {
      const from = action.reopen ? action.item.month : undefined
      const next = from ? closed.filter((c) => c.month < from) : [...closed, action.item]
      if (await save({ ...data, closings: next }, from)) {
        choose(max)
        ask(undefined)
      }
    } finally {
      wait(false)
    }
  }
  return (
    <div className="stack">
      <section className="panel stack">
        <div className="between">
          <h2>{last ? 'Consolidato fino a ' + label(last) : 'Prima chiusura mensile'}</h2>
          <button onClick={() => go('settings')}>Dati e backup</button>
        </div>
        <p>
          Consolida un mese dopo aver verificato gli estratti conto. La chiusura protegge anche i mesi
          precedenti. Puoi continuare a inserire movimenti con date successive.
        </p>
        {!min || min > max ? (
          <p>
            {!first
              ? 'Aggiungi un conto o una valutazione per iniziare.'
              : 'Non ci sono altri mesi conclusi da consolidare.'}
          </p>
        ) : (
          <>
            <label>
              Mese da consolidare
              <input
                type="month"
                min={min}
                max={max}
                value={month}
                onChange={(e) => choose(e.target.value)}
              />
            </label>
            {item ? (
              <>
                <h3 className="cap">{label(month)} · consuntivo</h3>
                <Totals item={item} />
                <p>
                  Le somme ancora da incassare sono stime. Verifica prima gli interessi e le operazioni in
                  sospeso. I movimenti previsti sono esclusi dal consuntivo.
                </p>
                <div className="row">
                  {!!pending && (
                    <button onClick={() => go('moves', '@pending')}>
                      Verifica operazioni in attesa ({pending}) prima di consolidare
                    </button>
                  )}
                  <button
                    disabled={!!pending}
                    className="primary"
                    onClick={() => ask({ item, reopen: false })}
                  >
                    <LockKeyhole />
                    Consolida mese
                  </button>
                  <button onClick={() => go('interest')}>Verifica interessi</button>
                </div>
              </>
            ) : (
              <p role="status">
                Scegli un mese da {label(min)} a {label(max)}.
              </p>
            )}
          </>
        )}
      </section>
      {!!closed.length && (
        <section className="panel stack">
          <h2>Chiusure salvate</h2>
          {[...closed].reverse().map((c) => (
            <details key={c.month}>
              <summary className="cap">
                {label(c.month)} · patrimonio <strong className="amount">{money(c.net)}</strong>
              </summary>
              <div className="stack separated">
                <Totals item={c} />
                {c.balances.map((b) => (
                  <div key={b.id} className="between">
                    <span>{b.name}</span>
                    <b className="amount">{money(b.value)}</b>
                  </div>
                ))}
                <button onClick={() => ask({ item: c, reopen: true })}>
                  <LockOpen />
                  Riapri da {label(c.month)}
                </button>
              </div>
            </details>
          ))}
        </section>
      )}
      {action && (
        <Modal title={action.reopen ? 'Riapri periodo' : 'Conferma chiusura'} onClose={() => ask(undefined)}>
          <div className="stack">
            <p>
              {action.reopen
                ? 'Rimuoverai la chiusura di ' +
                  label(action.item.month) +
                  ' e quelle successive. Potrai correggere lo storico dopo l’ultima chiusura rimasta. Saldi e movimenti resteranno invariati fino alla modifica.'
                : 'Confermi di aver verificato i saldi? Movimenti, condizioni economiche, budget e valutazioni fino a ' +
                  label(action.item.month) +
                  ' saranno protetti anche in caso di ripristino.'}
            </p>
            {action.item.balances.map((b) => (
              <div className="between" key={b.id}>
                <span>{b.name}</span>
                <strong className="amount">{money(b.value)}</strong>
              </div>
            ))}
            {action.reopen && (
              <p>
                Chiusure da rimuovere ·{' '}
                {closed
                  .filter((c) => c.month >= action.item.month)
                  .map((c) => label(c.month))
                  .join(', ')}
              </p>
            )}
            <div className="between">
              <button onClick={() => ask(undefined)}>Annulla</button>
              <button disabled={busy} className="primary" onClick={commit}>
                {action.reopen ? 'Conferma riapertura' : 'Conferma e consolida'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
