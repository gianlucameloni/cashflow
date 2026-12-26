import { useState } from 'react'
import { AccountNotice } from './ui'
import Papa from 'papaparse'
import { Download, Undo2 } from 'lucide-react'
import type { Data, Move, Props } from './types'
import { allMoves, cents, local, dateKey, uid, money, today, occurrences } from './model'
import { suggest, addCategories } from './financeOps'
type Mapping = {
  valueDate: string
  date: string
  name: string
  value: string
  category: string
  merchant: string
}
const labels: Mapping = {
  date: 'Data',
  valueDate: 'Data valuta',
  name: 'Descrizione',
  value: 'Importo',
  category: 'Categoria',
  merchant: 'Esercente',
}
type Key = keyof Mapping
const keys = Object.keys(labels) as Key[]
function csvDate(str: string) {
  const parts = str.trim().split(/[.\/-]/)
  if (parts.length !== 3) return ''
  if (parts[0].length !== 4) parts.reverse()
  const date = parts.map((p) => p.padStart(2, '0')).join('-')
  return /^\d{4}-\d\d-\d\d$/.test(date) && dateKey(local(date)) === date ? date : ''
}
function download(file: string, type: string, str: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([str], { type }))
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function Tools({ data, save, go, showDemo }: Props & { showDemo: () => void }) {
  const [rows, load] = useState<Record<string, string>[]>([])
  const [account, set] = useState(data.accounts[0]?.id || '')
  const [mapping, map] = useState<Mapping>(labels)
  const [omit, skip] = useState<number[]>([])
  const [message, tell] = useState('')
  const [limit, more] = useState(100)
  const [links, link] = useState<Record<number, string>>({})
  const source = [...data.accounts, ...data.cards].find((a) => a.id === account)
  const headers = Object.keys(rows[0] ?? {})
  function parse(file: File) {
    tell('')
    load([])
    skip([])
    link({})
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (s) => s.trim(),
      complete: (res) => {
        if (!res.data.length || res.errors.length)
          return tell('CSV non leggibile. Verifica intestazioni e separatori.')
        const saved = localStorage.getItem('mapping:' + account)
        const fields = res.meta.fields!
        const auto = Object.fromEntries(
          keys.map((k) => [k, fields.find((f) => f.toLowerCase() === labels[k].toLowerCase()) || '']),
        )
        map(saved ? JSON.parse(saved) : auto)
        load(res.data)
      },
      error: () => tell('Errore durante la lettura'),
    })
  }
  const movements = allMoves(data)
  const batch = uid()
  const seen = new Set<string>()
  const preview = rows.map((row, i) => {
    const name = row[mapping.name]?.trim(),
      value = cents(row[mapping.value]),
      start = csvDate(row[mapping.date] || '')
    const rule = name && suggest(data, name)
    const category = row[mapping.category] || (rule && rule.category) || 'Altro'
    const key = JSON.stringify([start, name, value])
    const valueDate =
      row[mapping.valueDate] && data.accounts.some((a) => a.id === account)
        ? csvDate(row[mapping.valueDate])
        : undefined
    const invalid =
      valueDate === '' ||
      !!(valueDate && source && source.start > valueDate) ||
      !name ||
      !value ||
      !source ||
      !start ||
      start < source.start
    const duplicate =
      seen.has(key) ||
      (!invalid &&
        movements.some(
          (m) =>
            ((m.account === account && m.value === value && (m.name === name || !!m.investId)) ||
              (m.to === account && m.value === -value)) &&
            occurrences(m, start, start).length,
        ))
    seen.add(key)
    const transfer =
      !!name && /giroconto|trasferimento/i.test(name) && data.accounts.some((a) => a.id === account)
    const item: Move = {
      id: uid(),
      batch,
      valueDate,
      name,
      start,
      category,
      account,
      value,
      merchant: row[mapping.merchant] || (rule && rule.merchant) || undefined,
      kind: value < 0 ? 'expense' : data.cards.some((c) => c.id === account) ? 'refund' : 'income',
    }
    if (links[i])
      Object.assign(item, {
        kind: 'transfer',
        account: value < 0 ? account : links[i],
        to: value < 0 ? links[i] : account,
        value: -Math.abs(value),
        category: '',
      })
    return {
      item,
      invalid,
      duplicate,
      transfer,
      checked: !invalid && (duplicate ? omit.includes(i) : !omit.includes(i)),
    }
  })
  const added = preview.filter((p) => p.checked).map((p) => p.item)
  async function apply() {
    if (!added.length) return
    if (
      await save(
        addCategories(
          { ...data, moves: [...data.moves, ...added] },
          added.map((m) => m.category),
        ),
      )
    ) {
      localStorage.setItem('mapping:' + account, JSON.stringify(mapping))
      load([])
      tell('Importati ' + added.length + ' movimenti.')
    }
  }
  const batches = [...new Set(data.moves.map((m) => m.batch).filter(Boolean))].reverse()
  function exportCSV() {
    const output = movements.map((m) => ({
      Data: m.start,
      'Data valuta': m.valueDate,
      Descrizione: m.name,
      Importo: (m.value / 100).toFixed(2).replace('.', ','),
      Categoria: m.category,
      Esercente: m.merchant,
      Strumento: [...data.accounts, ...data.cards].find((a) => a.id === m.account)?.name,
      Destinazione: data.accounts.find((a) => a.id === m.to)?.name,
      Frequenza: m.frequency,
      Intervallo: m.interval,
      Fine: m.end,
      Note: m.notes,
      Origine: m.investId ? 'Investimenti' : 'Registro',
    }))
    download(
      'movimenti.csv',
      'text/csv',
      '\uFEFF' + Papa.unparse(output, { delimiter: ';', escapeFormulae: /^[=+@\t\r]|^-[^0-9]/ }),
    )
  }
  return (
    <div className="stack">
      {message && (
        <div role="status" className="alert">
          {message}
        </div>
      )}
      <section className="panel between">
        <div>
          <h2>Situazione iniziale e periodi</h2>
          <p>Imposta saldi, vincoli e debiti iniziali o consolida i mesi verificati.</p>
        </div>
        <div className="row">
          <button onClick={() => go('baseline')}>Situazione iniziale</button>
          <button onClick={() => go('periods')}>Periodi</button>
        </div>
      </section>
      <section className="stack panel">
        <h2>Importa estratto conto</h2>
        {!source && (
          <AccountNotice onOpen={() => go('accounts')}>
            <span id="import-hint">
              Per importare un CSV, aggiungi un conto. Poi torna qui per scegliere dove registrare i
              movimenti.
            </span>
          </AccountNotice>
        )}
        <p>
          CSV con intestazioni, data italiana o ISO e importi con segno negativo per le spese. La mappatura
          delle colonne rimane nel browser per ogni conto.
        </p>
        <div className="grid2">
          <label>
            Strumento
            <select
              aria-describedby={!source ? 'import-hint' : undefined}
              disabled={!source}
              value={account}
              onChange={(e) => {
                set(e.target.value)
                load([])
              }}
            >
              {!source && <option value="">Nessun conto disponibile</option>}
              {[...data.accounts, ...data.cards].map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            File CSV
            <input
              key={account}
              type="file"
              accept=".csv,text/csv"
              aria-describedby={!source ? 'import-hint' : undefined}
              disabled={!source}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) parse(file)
                e.target.value = ''
              }}
            />
          </label>
        </div>
        {!!rows.length && (
          <>
            <div className="grid3">
              {keys.map((k) => (
                <label key={k}>
                  {labels[k]}
                  <select
                    value={mapping[k]}
                    onChange={(e) => {
                      skip([])
                      link({})
                      map({ ...mapping, [k]: e.target.value })
                    }}
                  >
                    <option value="">—</option>
                    {headers.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <h3>
              Anteprima · {added.length} di {rows.length} selezionati
            </h3>
            {preview.some((row) => row.invalid) && (
              <p>
                Per includere le righe non valide, verifica la mappatura di data, descrizione e importo. Le
                date non possono precedere il saldo iniziale dello strumento.
              </p>
            )}
            {!added.length && preview.some((row) => !row.invalid) && (
              <p role="status">
                Seleziona almeno una riga valida. I possibili duplicati sono esclusi in automatico.
              </p>
            )}
            <div style={{ overflow: 'auto', maxHeight: 420 }}>
              <table>
                <thead>
                  <tr>
                    {['Includi', 'Data', 'Descrizione', 'Categoria', 'Importo', 'Verifica'].map((n) => (
                      <th key={n}>{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.slice(0, limit).map(({ item, invalid, duplicate, transfer, checked }, i) => (
                    <tr key={i}>
                      <td>
                        <input
                          aria-label={'Riga ' + (i + 1)}
                          type="checkbox"
                          checked={checked}
                          disabled={invalid}
                          onChange={() => skip(omit.includes(i) ? omit.filter((n) => n !== i) : [...omit, i])}
                        />
                      </td>
                      <td>{item.start}</td>
                      <td>{item.name}</td>
                      <td>{item.category}</td>
                      <td className="amount">{money(item.value)}</td>
                      <td>
                        {invalid
                          ? 'Riga non valida'
                          : duplicate
                            ? 'Possibile duplicato'
                            : transfer
                              ? 'Possibile giroconto'
                              : ''}
                        {transfer && data.accounts.length < 2 && (
                          <small> · Aggiungi un secondo conto per registrare un giroconto.</small>
                        )}
                        {transfer && data.accounts.length > 1 && (
                          <select
                            aria-label="Altro conto"
                            value={links[i] || ''}
                            onChange={(e) => link({ ...links, [i]: e.target.value })}
                          >
                            <option value="">Movimento semplice</option>
                            {data.accounts
                              .filter((a) => a.id !== account)
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {limit < rows.length && <button onClick={() => more(limit + 100)}>Mostra altre righe</button>}
            </div>
            <button className="primary" disabled={!added.length} onClick={apply}>
              Importa {added.length} movimenti
            </button>
          </>
        )}
        {batches.map((b) => (
          <div className="between" key={b}>
            Importazione {b?.slice(0, 8)} · {data.moves.filter((m) => m.batch === b).length} movimenti
            <button
              onClick={() =>
                confirm('Annullare l’importazione, comprese le modifiche a questi movimenti?') &&
                save({ ...data, moves: data.moves.filter((m) => m.batch !== b) })
              }
            >
              <Undo2 /> Annulla importazione
            </button>
          </div>
        ))}
      </section>
      <section className="panel stack">
        <h2>Esportazione e backup</h2>
        <p>
          Il CSV elenca i movimenti e le regole ricorrenti. Il backup JSON comprende tutti i dati finanziari.
          Conservalo in un luogo sicuro.
        </p>
        {!movements.length && (
          <p id="export-hint">
            Per esportare un CSV, registra o importa almeno un movimento. Puoi già creare o ripristinare un
            backup JSON.
          </p>
        )}
        <div className="row">
          <button
            aria-describedby={!movements.length ? 'export-hint' : undefined}
            onClick={exportCSV}
            disabled={!movements.length}
          >
            <Download />
            Esporta CSV
          </button>
          <button
            onClick={() =>
              download('cashflow-' + today() + '.json', 'application/json', JSON.stringify(data))
            }
          >
            <Download />
            Backup JSON
          </button>
        </div>
        <label>
          Ripristina backup JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                const restored = JSON.parse(await file.text()) as Data
                if (
                  confirm('Sostituire tutti i dati con il backup? Questa operazione è irreversibile.') &&
                  (await save(restored))
                ) {
                  load([])
                  set(restored.accounts[0]?.id || '')
                  tell('Backup ripristinato.')
                }
              } catch {
                tell('Backup non valido.')
              }
            }}
          />
        </label>
      </section>
      <section className="panel between">
        <div>
          <h2>Modalità dimostrativa</h2>
          <p>I dati di esempio restano separati dai tuoi.</p>
        </div>
        <button onClick={showDemo}>Esplora la demo</button>
      </section>
    </div>
  )
}
