import { useEffect, useState } from 'react'
import { Clock3, Download, ShieldCheck, Undo2 } from 'lucide-react'
import type { Data, Props } from './types'
import { backupFile } from './backup'
import { deleted, changes, sections } from './changes'
import { schema, validate } from './schema'
import { checkClosingUpdate } from './closing'
import { Modal } from './ui'
import { money, today, forecast, records } from './model'
import { wealthAt } from './analytics'
type Status = {
  version: string
  commit: string
  channel: string
  keep: number
  lastCheck: string
  issue: string
  files: string[]
  history: { version: number; created: string; sections: string[]; trash: number }[]
}
const display = (s: string) => new Date(s).toLocaleString('it-IT')
async function load(path = '', post = false) {
  const r = await fetch('/api/maintenance' + path, { method: post ? 'POST' : 'GET' })
  const json = await r.json()
  if (!r.ok) throw Error(json.message || 'Verifica non riuscita.')
  return json
}
function net(data: Data) {
  const day = today()
  const row = forecast(data, day.slice(0, 7), '', true).rows[Number(day.slice(-2)) - 1]
  return wealthAt(
    data.assets,
    row,
    records(data, '1900-01-01', day).filter((e) => e.item.status !== 'planned'),
    data.invest,
  ).net
}
function download(data: Data) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(backupFile(data))], { type: 'application/json' }))
  link.download = 'cashflow-' + today() + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function Maintenance({ data, save, go, demo }: Props & { demo: boolean }) {
  const [status, set] = useState<Status>(),
    [notice, tell] = useState(''),
    [busy, wait] = useState(false)
  const [preview, show] = useState<{ data: Data; name: string }>(),
    [filter, trash] = useState(false)
  async function run(fn: () => Promise<void>) {
    wait(true)
    tell('')
    try {
      await fn()
    } catch (e) {
      tell((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const reload = async () => set(await load())
  useEffect(() => {
    if (!demo) void run(reload)
  }, [demo])
  if (demo)
    return (
      <section className="panel">
        La cronologia e le copie locali sono disponibili dopo l’uscita dalla demo.
      </section>
    )
  function open(key: string, name: string) {
    void run(async () => show({ data: await load('/' + key), name }))
  }
  async function recover(next: Data, name: string) {
    await run(async () => {
      const validated = schema.parse(next)
      validate(validated)
      checkClosingUpdate(schema.parse(data), validated)
      if (!confirm(name + '? La versione attuale resterà nella cronologia.')) return
      if (!(await save(validated, undefined, true)))
        throw Error('Ripristino non riuscito. Controlla la versione e le chiusure.')
      show(undefined)
      await reload()
      tell('Ripristino completato.')
    })
  }
  const message = notice && (
    <p role="status" className="alert">
      {notice}
    </p>
  )
  if (!status) return <div className="panel">{message || 'Apertura archivio…'}</div>
  const rows = status.history.filter((h) => !filter || h.trash)
  const current = status.channel === 'Edge' ? 'edge-' + status.commit.slice(0, 12) : status.version
  return (
    <div className="stack archive-view">
      {!preview && message}
      <section className="panel stack">
        <div className="between">
          <div>
            <h2>Stato dell’archivio</h2>
            <small>Controllo orario · {display(status.lastCheck)}</small>
          </div>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await load('/check', true)
                await reload()
              })
            }
          >
            <ShieldCheck />
            Verifica ora
          </button>
        </div>
        <p className={status.issue ? 'alert' : ''}>
          {status.issue || 'SQLite, dati, periodi consolidati e copia del giorno verificati.'}
        </p>
        <div className="between">
          <div>
            <b>
              {status.channel} · {current}
            </b>
            <small>
              Versione {status.version} · Commit {status.commit.slice(0, 12)}
            </small>
          </div>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { latest, stable } = await load('/update', true)
                tell(
                  stable
                    ? 'Ultima release Stable su GitHub · ' + latest
                    : latest === status.commit
                      ? 'Questa revisione coincide con l’ultima build Edge riuscita.'
                      : 'Ultima immagine Edge pubblicata · edge-' + latest.slice(0, 12),
                )
              })
            }
          >
            Verifica su GitHub
          </button>
        </div>
      </section>
      <section className="panel stack">
        <div className="between">
          <h2>Copie locali</h2>
          <button onClick={() => go('settings')}>Esporta o importa JSON</button>
        </div>
        <p>
          Ultime {status.keep} copie giornaliere e copie prima delle migrazioni in /data/backups. Salva anche
          un backup su un altro dispositivo.
        </p>
        {status.files.map((file) => (
          <button key={file} className="lineitem" disabled={busy} onClick={() => open(file, file)}>
            <Clock3 />
            {file}
          </button>
        ))}
      </section>
      <section className="panel stack">
        <div className="between">
          <h2>Ultime 30 modifiche</h2>
          <button aria-pressed={filter} onClick={() => trash(!filter)}>
            {filter ? 'Tutte le modifiche' : 'Cestino'}
          </button>
        </div>
        <p>
          {filter
            ? 'Apri la modifica che ha eliminato un elemento per recuperarlo singolarmente.'
            : 'Ogni riga apre la versione precedente alla modifica. Il ripristino completo annulla anche le modifiche successive.'}
        </p>
        {!rows.length && <p>Nessun elemento da mostrare.</p>}
        {rows.map((h) => (
          <div key={h.version} className="between">
            <div>
              <b>{h.sections.join(' · ') || 'Salvataggio'}</b>
              <small>
                {display(h.created)} · v{h.version} → v{h.version + 1}
                {!!h.trash && ' · Eliminati ' + h.trash}
              </small>
            </div>
            <button disabled={busy} onClick={() => open(String(h.version), 'Versione ' + h.version)}>
              <Undo2 />
              {h === status.history[0] ? 'Anteprima versione precedente' : 'Anteprima'}
            </button>
          </div>
        ))}
      </section>
      {preview && (
        <Modal
          title={preview.name}
          onClose={() => {
            show(undefined)
            tell('')
          }}
        >
          <div className="stack">
            <p>Il ripristino sostituisce l’intero registro. Le chiusure esistenti restano protette.</p>
            <p>Differenze rispetto a oggi · {changes(preview.data, data).join(', ') || 'Nessuna'}</p>
            <div className="between">
              <b>Patrimonio netto oggi</b>
              <span className="amount">
                {money(net(data))} → {money(net(preview.data))}
              </span>
            </div>
            <div className="between">
              <b>Movimenti registrati</b>
              <span>
                {data.moves.length} → {preview.data.moves.length}
              </span>
            </div>
            <div className="row">
              <button onClick={() => download(preview.data)}>
                <Download />
                Scarica
              </button>
              <button
                disabled={busy}
                className="primary"
                onClick={() => recover(preview.data, 'Ripristinare l’intera versione')}
              >
                Ripristina questa versione
              </button>
            </div>
            {message}
            {deleted(preview.data, data).length > 0 && (
              <>
                <h3>Elementi assenti dal registro attuale</h3>
                <p>
                  Recupera un elemento alla volta. Se mancano collegamenti, recupera prima i dati da cui
                  dipende.
                </p>
                {deleted(preview.data, data).map(({ key, id, title }) => (
                  <div className="between" key={key + id}>
                    <span>
                      {sections[key]} · {title}
                    </span>
                    <button
                      disabled={busy}
                      onClick={() =>
                        recover(
                          {
                            ...data,
                            [key]: [...(data[key] ?? []), preview.data[key]!.find((i) => i.id === id)!],
                          },
                          'Recuperare ' + title,
                        )
                      }
                    >
                      Recupera
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
