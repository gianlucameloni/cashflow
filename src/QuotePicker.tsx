import { useEffect, useRef, useState } from 'react'
import { HelpTip } from './ui'
import { pretty } from './MoveForm'
import { code, isin } from './investSchema'
import { listingLabel, type Identity, type Listing, type Source } from './listings'

type Result = {
  error?: string
  calls: number
  remaining: number
  daily: number
  date?: string
  price?: number
  listings?: Listing[]
}

export function QuotePicker({
  identity,
  current,
  onChange,
}: {
  identity: Identity
  current?: Source
  onChange: (value?: Listing) => void
}) {
  const [list, setList] = useState<Listing[]>()
  const [index, select] = useState('')
  const [result, show] = useState<Result>()
  const [issue, warn] = useState('')
  const [busy, wait] = useState<'search' | 'test'>()
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const valid =
    isin.safeParse(identity.isin).success &&
    code.safeParse(identity.ticker).success &&
    code.safeParse(identity.market).success
  const selected = index !== '' ? list?.[Number(index)] : undefined
  async function run(listing?: Listing) {
    if (busy) return
    const controller = new AbortController()
    active.current = controller
    wait(listing ? 'test' : 'search')
    onChange()
    warn('')
    show(undefined)
    if (!listing) {
      select('')
      setList(undefined)
    }
    try {
      const response = await fetch('/api/quotes/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...identity, listing }),
        signal: controller.signal,
      })
      const data = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok) return warn(data.message || 'Richiesta non riuscita.')
      show(data)
      if (data.error) return warn(data.error)
      if (listing && data.price > 0 && data.date) onChange(listing)
      if (!listing) setList(data.listings)
    } catch {
      if (!controller.signal.aborted) warn('Server non raggiungibile. Riprova o scegli la fonte manuale.')
    } finally {
      wait(undefined)
    }
  }
  return (
    <fieldset className="fin-fields">
      <legend>
        Quotazioni in euro
        <HelpTip label="Mercato di quotazione">
          Puoi usare la chiusura di un’altra borsa per lo stesso ISIN. Ad esempio, puoi acquistare a Milano e
          usare il prezzo di Amsterdam. Gli orari e i prezzi di chiusura possono differire. Le operazioni
          restano sul mercato di acquisto.
        </HelpTip>
      </legend>
      {current && <small className="fin-wide">Fonte salvata · {listingLabel(current)}</small>}
      <div className="fin-wide">
        <button type="button" disabled={!valid || !!busy} onClick={() => run()}>
          {busy === 'search' ? 'Ricerca in corso…' : 'Cerca quotazioni disponibili'}
        </button>
      </div>
      <small className="fin-wide">
        {valid
          ? 'Cerca per ISIN e testa una sede prima di salvare. Ogni passaggio usa al massimo una chiamata. Il test non salva prezzi.'
          : 'Completa ISIN, ticker e mercato di negoziazione per cercare le quotazioni.'}
      </small>
      {list?.length === 0 && (
        <p role="status" className="fin-wide">
          Nessuna quotazione in euro per questo ISIN. Prova un altro fornitore o scegli Manuale.
        </p>
      )}
      {!!list?.length && (
        <>
          <label className="fin-wide">
            Sede di quotazione
            <select
              disabled={!!busy}
              value={index}
              onChange={(e) => {
                select(e.target.value)
                show(undefined)
                warn('')
                onChange()
              }}
            >
              <option value="">Scegli una sede</option>
              {list.map((l, n) => (
                <option key={n} value={n}>
                  {listingLabel({ ...identity, ...l })}
                  {identity.market === l.quoteMarket ? ' · Mercato di acquisto' : ''}
                </option>
              ))}
            </select>
          </label>
          {selected && selected.quoteMarket !== identity.market && (
            <small className="fin-wide">
              La sede scelta è diversa dal mercato di acquisto ({identity.market}). Le chiusure possono
              differire.
            </small>
          )}
          <div className="fin-wide">
            <button type="button" disabled={!selected || !!busy} onClick={() => run(selected)}>
              {busy === 'test' ? 'Verifica in corso…' : 'Testa quotazione'}
            </button>
          </div>
        </>
      )}
      {issue && (
        <p role="alert" className="negative fin-wide">
          {issue}
        </p>
      )}
      {result && (
        <div role="status" className="fin-wide">
          {result.price && result.date && (
            <p>
              Chiusura del {pretty(result.date)} ·{' '}
              <b className="amount">{result.price.toLocaleString('it-IT', { maximumFractionDigits: 6 })} €</b>
            </p>
          )}
          <small>
            {result.calls ? '1 chiamata effettuata' : 'Nessuna nuova chiamata'} · Quota locale residua{' '}
            {result.remaining} di {result.daily}
          </small>
        </div>
      )}
    </fieldset>
  )
}
