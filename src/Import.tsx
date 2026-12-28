import { useListOrder } from './ListOrderControl'
import { useState, useMemo, useRef } from 'react'
import { AccountNotice } from './ui'
import Papa from 'papaparse'
import { Download, Undo2 } from 'lucide-react'
import type { Move, Props } from './types'
import { allMoves, cents, local, dateKey, uid, money, today } from './model'
import { bankReview, commitReview, keepMapping, readMapping } from './reconcile'
import { backupFile, backupData } from './backup'
import { schema, validate } from './schema'
import { defaultSource } from './defaults'
import { bookingDate, stateAt } from './posting'
import { pretty, statusNames } from './MoveForm'
import './reconcile.css'
type Mapping = {
  valueDate: string
  date: string
  name: string
  value: string
  category: string
  merchant: string
  currency: string
}
const labels: Mapping = {
  date: 'Data',
  valueDate: 'Data valuta',
  name: 'Descrizione',
  value: 'Importo',
  category: 'Categoria',
  merchant: 'Esercente',
  currency: 'Divisa',
}
type Key = keyof Mapping
const keys = Object.keys(labels) as Key[]
function csvDate(str: string) {
  const parts = str.trim().split(/[.\/-]/)
  if (parts.length !== 3) return ''
  if (parts[0].length !== 4) parts.reverse()
  const date = parts.map((p) => p.padStart(2, '0')).join('-')
  return /^\d{4}-\d\d-\d\d$/.test(date) && date >= '1900' && date < '2200' && dateKey(local(date)) === date
    ? date
    : ''
}
function download(file: string, type: string, str: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([str], { type }))
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function Tools({ page, data, save, go, showDemo, focusAccount }: Props & { showDemo: () => void }) {
  const order = useListOrder()
  const [rows, load] = useState<Record<string, string>[]>([])
  const [account, set] = useState(
    data.accounts.find((a) => a.id === focusAccount)?.id || defaultSource(data, { date: today() }),
  )
  const [mapping, map] = useState<Mapping>(labels)
  const [choices, choose] = useState<Record<number, string>>({})
  const [busy, wait] = useState(false)
  const [onlyReview, filter] = useState(false)
  const generation = useRef(0)
  const [message, tell] = useState('')
  const [limit, more] = useState(100)

  const source = [...data.accounts, ...data.cards].find((a) => a.id === account)
  const headers = Object.keys(rows[0] ?? {})
  function parse(file: File) {
    tell('')
    load([])
    const current = ++generation.current
    choose({})
    more(100)
    filter(false)
    if (file.size > 2_000_000) return tell('Dividi il file in parti da massimo 2 MB.')
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (s) => s.trim(),
      complete: (res) => {
        if (current !== generation.current) return
        if (!res.data.length || res.errors.length || Object.keys(res.meta.renamedHeaders ?? {}).length)
          return tell('CSV non leggibile. Verifica intestazioni e separatori.')
        const fields = res.meta.fields!
        const alternatives: Record<Key, string[]> = {
          name: ['causale', 'operazione', 'dettaglio'],
          date: ['data operazione', 'data contabile', 'data registrazione'],
          valueDate: [],
          value: ['ammontare', 'importo eur', 'importo (€)'],
          category: [],
          merchant: ['beneficiario'],
          currency: ['currency', 'codice valuta'],
        }
        const auto = Object.fromEntries(
          keys.map((k) => [
            k,
            [labels[k].toLowerCase(), ...alternatives[k]]
              .map((alias) => fields.find((f) => f.toLowerCase() === alias))
              .find(Boolean) ?? '',
          ]),
        ) as Mapping
        map(readMapping('mapping:' + account, fields, auto))
        load(res.data)
      },
      error: () => tell('Errore durante la lettura'),
    })
  }
  const movements = allMoves(data)
  const bank = data.accounts.some((a) => a.id === account)
  const duplicateField =
    new Set(Object.values(mapping).filter(Boolean)).size !== Object.values(mapping).filter(Boolean).length
  const reviewed = useMemo(() => {
    const batch = uid()
    return bankReview(
      data,
      account,
      rows.map((row): Move => {
        const value = cents(row[mapping.value])
        return {
          id: uid(),
          batch,
          posting: { origin: 'bank' },
          valueDate: bank && row[mapping.valueDate] ? csvDate(row[mapping.valueDate]) : undefined,
          name: row[mapping.name]?.trim() || '',
          start: csvDate(row[mapping.date] || ''),
          category: row[mapping.category]?.trim() || '',
          account,
          value,
          merchant: row[mapping.merchant]?.trim() || undefined,
          kind: value < 0 ? 'expense' : bank ? 'income' : 'refund',
        }
      }),
    )
  }, [rows, mapping, data, account, bank])
  const preview = reviewed.map((result, i) => {
    const { item, targets, blocked, reason } = result
    const invalid =
      blocked ||
      duplicateField ||
      !!(mapping.currency && rows[i][mapping.currency]?.trim().toUpperCase() !== 'EUR') ||
      !source ||
      !item.name ||
      !item.start ||
      item.start < source.start ||
      !item.value ||
      !Number.isSafeInteger(item.value) ||
      (item.valueDate !== undefined && item.valueDate < source.start)
    const choice = choices[i] ?? (invalid || reason ? 'skip' : 'new')
    const target = targets.find((t) => t.key === choice)
    const selected = choice.startsWith('transfer:') ? choice.slice(9) : ''
    const validChoice =
      !!target ||
      choice === 'new' ||
      (bank && data.accounts.some((a) => a.id === selected && a.id !== account && a.start <= item.start))
    const next: Move = selected
      ? {
          ...item,
          kind: 'transfer',
          account: item.value < 0 ? account : selected,
          to: item.value < 0 ? selected : account,
          value: -Math.abs(item.value),
          category: '',
          merchant: undefined,
        }
      : item
    return { ...result, invalid, choice, i, target, checked: !invalid && validChoice, next }
  })
  const added = preview.filter((p) => p.checked)
  const matches = added.filter((p) => p.target)
  const conflict = new Set(matches.map((p) => p.target!.key)).size !== matches.length
  const toShow = onlyReview ? preview.filter((p) => p.reason || p.invalid) : preview
  async function apply() {
    if (!added.length || busy || conflict) return
    if (
      matches.length &&
      !confirm(
        `Applicare gli abbinamenti (${matches.length}) e aggiungere i nuovi movimenti (${added.length - matches.length})? Gli abbinamenti aggiornano i dati esistenti. Per annullarli puoi ripristinare l’intero archivio locale in Manutenzione finché la versione precedente è fra le ultime 30 modifiche.`,
      )
    )
      return
    wait(true)
    try {
      const next = commitReview(
        data,
        added.map((p) => ({ item: p.next, target: p.target })),
      )
      if (await save(next)) {
        keepMapping('mapping:' + account, mapping)
        load([])
        tell(
          (added.length === 1 ? 'Importato 1 movimento.' : 'Importati ' + added.length + ' movimenti.') +
            (matches.length ? ' Abbinamenti inclusi · ' + matches.length : ''),
        )
      }
    } finally {
      wait(false)
    }
  }
  const batches = [...new Set(data.moves.map((m) => m.batch).filter(Boolean))].reverse()
  function exportCSV() {
    const output = movements.map((m) => ({
      Data: m.start,
      'Data valuta': m.valueDate,
      Stato: statusNames[m.frequency ? (m.status ?? 'confirmed') : stateAt(m, m.start, today())],
      'Data contabile':
        m.frequency || m.status === 'cancelled' || m.status === 'planned'
          ? undefined
          : bookingDate(m, m.start),
      'Ritardo contabile': m.posting?.days,
      'Solo lunedì-venerdì': m.posting?.weekdays,
      'Data accredito': m.posting?.arrival,
      Conferma:
        m.posting?.origin === 'bank'
          ? 'Estratto conto'
          : m.status === 'pending' && bookingDate(m, m.start)
            ? 'Automatica'
            : m.posting?.origin === 'manual'
              ? 'Manuale'
              : undefined,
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
      {page === 'import' ? (
          <section className="stack panel">
            <div className="between">
              <h2>Importa estratto conto</h2>
              <button onClick={() => go('reconcile')}>Verifica saldi</button>
            </div>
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
                    generation.current++
                    set(e.target.value)
                    load([])
                  }}
                >
                  {!source && <option value="">Nessun conto disponibile</option>}
                  {[...order('accounts', data.accounts), ...order('cards', data.cards)].map((a) => (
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
                          choose({})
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
                {duplicateField && <p role="alert">Abbina ciascuna colonna a un solo campo.</p>}
                {conflict && <p role="alert">Usa ciascun abbinamento una sola volta.</p>}
                <p>
                  Per le corrispondenze scegli l’azione dal menu. Spuntare una riga esclusa crea un nuovo
                  movimento. Confermare una ricorrenza aggiorna solo la singola data. I giroconti collegano i due
                  conti e le carte si saldano senza generare spese aggiuntive.
                </p>
                <label className="verify-filter">
                  <input type="checkbox" checked={onlyReview} onChange={(e) => filter(e.target.checked)} /> Solo
                  righe da verificare ({preview.filter((p) => p.reason || p.invalid).length})
                </label>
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
                <div className="verify-preview">
                  {toShow
                    .slice(0, limit)
                    .map(({ item, invalid, targets, choice, reason, blocked, learned, checked, i, next }) => (
                      <div key={i} className="verify-item">
                        <input
                          aria-label={'Riga ' + (i + 1)}
                          type="checkbox"
                          disabled={invalid}
                          checked={checked}
                          onChange={() => choose({ ...choices, [i]: checked ? 'skip' : 'new' })}
                        />
                        <div>
                          <b>{item.name || 'Senza descrizione'}</b>
                          <small>
                            Riga {i + 1} · {item.start ? pretty(item.start) : 'Data non valida'} ·{' '}
                            {next.to ? 'Giroconto' : item.category}
                            {learned && !next.to ? ' · Dallo storico' : ''}
                            {next.merchant ? ' · ' + next.merchant : ''}
                          </small>
                          {reason && <small>{reason}</small>}
                        </div>
                        <b className="amount">{Number.isFinite(item.value) ? money(item.value) : '—'}</b>
                        {invalid ? (
                          <small>
                            {blocked ? 'Periodo consolidato' : 'Riga non valida · verifica campi e divisa EUR'}
                          </small>
                        ) : (
                          <select
                            className={targets.length ? 'verify-sensitive' : ''}
                            aria-label={'Azione riga ' + (i + 1)}
                            value={choice}
                            onChange={(e) => choose({ ...choices, [i]: e.target.value })}
                          >
                            <option value="skip">Ignora</option>
                            <option value="new">Nuovo movimento</option>
                            {targets.map((t) => (
                              <option value={t.key} key={t.key}>
                                {t.label} · {pretty(t.date)} · {money(t.amount)}
                              </option>
                            ))}
                            {bank &&
                              order('accounts', data.accounts)
                                .filter((a) => a.id !== account && a.start <= item.start)
                                .map((a) => (
                                  <option key={a.id} value={'transfer:' + a.id}>
                                    Giroconto {item.value < 0 ? 'a' : 'da'} {a.name}
                                  </option>
                                ))}
                          </select>
                        )}
                      </div>
                    ))}
                  {limit < toShow.length && <button onClick={() => more(limit + 100)}>Mostra altre righe</button>}
                </div>
                <button className="primary" disabled={!added.length || busy || conflict} onClick={apply}>
                  Importa {added.length} {added.length === 1 ? 'movimento' : 'movimenti'}
                </button>
              </>
            )}
            {batches.map((b) => {
              const items = data.moves.filter((m) => m.batch === b)
              const dates = items.map((m) => m.start).sort()
              const accounts = [
                ...new Set(
                  items.map((m) => [...data.accounts, ...data.cards].find((a) => a.id === m.account)?.name),
                ),
              ]
              const period = pretty(dates[0]) + (dates[0] === dates.at(-1) ? '' : ' – ' + pretty(dates.at(-1)!))
              const scope = accounts.join(', ') + ' · ' + period
              const count = items.length === 1 ? '1 movimento aggiunto' : items.length + ' movimenti aggiunti'
              return (
                <div className="stack" key={b}>
                  <strong>{scope}</strong>
                  <small>Lotto {b?.slice(0, 8)} · Gli abbinamenti resteranno attivi.</small>
                  <button
                    onClick={() =>
                      confirm(
                        'Eliminare ' +
                          count +
                          ' (' +
                          scope +
                          '), incluse le modifiche successive a queste voci? Gli abbinamenti restano attivi. Per annullarli verifica la versione precedente in Manutenzione. Il ripristino riguarda tutto l’archivio.',
                      ) && save({ ...data, moves: data.moves.filter((m) => m.batch !== b) })
                    }
                  >
                    <Undo2 /> Elimina {count}
                  </button>
                </div>
              )
            })}
          </section>
      ) : (
        <>
          <section className="panel stack">
            <div className="between">
              <h2>Esportazione e backup</h2>
              <button onClick={() => go('maintenance')}>Backup automatici</button>
            </div>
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
                  download('cashflow-' + today() + '.json', 'application/json', JSON.stringify(backupFile(data)))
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
                    const restored = schema.parse(backupData(JSON.parse(await file.text())))
                    validate(restored)
                    if (
                      confirm(
                        'Sostituire tutti i dati con il backup? In Manutenzione puoi recuperare le ultime 30 modifiche dell’archivio locale.',
                      ) &&
                      (await save(restored, undefined, true))
                    ) {
                      generation.current++
                      load([])
                      set(defaultSource(restored, { date: today() }))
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
        </>
      )}
    </div>
  )
}
