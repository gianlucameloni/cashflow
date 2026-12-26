import { useMemo, useState } from 'react'
import Papa from 'papaparse'
import { fields, keys, previewTrades, suggestColumns } from './brokerParser'
import type { Invest } from './invest'
import type { Account } from './types'
import { money } from './ledger'
import { pretty } from './MoveForm'

export function BrokerImport({
  invest,
  accounts,
  save,
  busy,
}: {
  invest: Invest
  accounts: Account[]
  save: (next: Invest) => void
  busy: boolean
}) {
  const [portfolio, set] = useState(invest.portfolios[0].id)
  const [rows, load] = useState<Record<string, string>[]>([])
  const [mapping, map] = useState(suggestColumns([]))
  const [error, warn] = useState('')
  const [omit, toggle] = useState<number[]>([])
  const account = accounts.find((a) => a.id === invest.portfolios.find((p) => p.id === portfolio)?.account)
  function read(file: File) {
    load([])
    warn('')
    toggle([])
    if (file.size > 2_000_000) return warn('Dividi il file in parti da massimo 2 MB.')
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
      complete: (r) => {
        if (
          !r.data.length ||
          r.errors.length ||
          !r.meta.fields ||
          (r.meta.renamedHeaders && Object.keys(r.meta.renamedHeaders).length)
        )
          return warn('Verifica che il CSV abbia intestazioni univoche e separatori coerenti.')
        map(suggestColumns(r.meta.fields))
        load(r.data)
      },
      error: () => warn('Lettura del file non riuscita.'),
    })
  }
  const lines = useMemo(
    () => previewTrades(invest, portfolio, rows, mapping, account?.start || ''),
    [invest, portfolio, rows, mapping, account?.start],
  )
  const selected = lines
    .filter((l) => !l.reason && l.duplicate === omit.includes(l.index))
    .map((l) => l.trade)
  return (
    <div className="fin-stack">
      <p>
        CSV di acquisti e vendite in euro, una riga per eseguito. Usa una colonna per campo e includi i titoli
        già censiti. Escludi gli acquisti già compresi nella posizione iniziale e i PAC confermati.
      </p>
      <div className="fin-fields">
        <label>
          Portafoglio
          <select
            value={portfolio}
            onChange={(e) => {
              set(e.target.value)
              toggle([])
            }}
          >
            {invest.portfolios.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          File CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) read(f)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {error && (
        <p className="negative" role="alert">
          {error}
        </p>
      )}
      {!!rows.length && (
        <>
          <p>
            Abbina le colonne dell’estratto. Usa Acquisto o Vendita e quantità senza separatore delle
            migliaia. Commissioni e imposte assenti valgono zero.
          </p>
          <div className="fin-fields">
            {keys.map((k) => (
              <label key={k}>
                {fields[k][0]}
                <select
                  value={mapping[k]}
                  onChange={(e) => {
                    map({ ...mapping, [k]: e.target.value })
                    toggle([])
                  }}
                >
                  <option value="">
                    {['fees', 'tax', 'currency'].includes(k) ? 'Facoltativo' : 'Scegli una colonna'}
                  </option>
                  {Object.keys(rows[0]).map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <h3>
            Anteprima · {selected.length} di {rows.length} operazioni
          </h3>
          <small>
            I possibili duplicati sono esclusi. Controlla gli eseguiti identici prima di includerli. Il saldo
            di {account?.name} sarà aggiornato con le operazioni selezionate.
          </small>
          <div className="broker-preview">
            {lines.map(({ index: i, trade: t, symbol, duplicate, reason }) => (
              <label key={i} className="fin-check">
                <input
                  type="checkbox"
                  disabled={!!reason}
                  checked={!reason && duplicate === omit.includes(i)}
                  onChange={() => toggle(omit.includes(i) ? omit.filter((x) => x !== i) : [...omit, i])}
                />
                <span>
                  Riga {i + 1} · {symbol}{' '}
                  {reason || (
                    <>
                      {t.kind === 'buy' ? 'Acquisto' : 'Vendita'} · {pretty(t.date)}
                      <small className="amount">
                        {t.quantity} × {t.price} € · Commissioni {money(t.fees)} · Imposte {money(t.tax)}
                      </small>
                      {duplicate && <b>Possibile duplicato</b>}
                    </>
                  )}
                </span>
              </label>
            ))}
          </div>
          {!selected.length && <small>Seleziona almeno una riga valida per importare.</small>}
          <button
            className="primary"
            disabled={!selected.length || busy}
            onClick={() => save({ ...invest, trades: [...invest.trades, ...selected] })}
          >
            Importa {selected.length} {selected.length === 1 ? 'operazione' : 'operazioni'}
          </button>
        </>
      )}
    </div>
  )
}
