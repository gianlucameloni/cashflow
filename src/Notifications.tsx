import { useEffect, useMemo, useState } from 'react'
import {
  Bell,
  CalendarClock,
  ChartPie,
  ChevronRight,
  Clock3,
  CreditCard,
  Landmark,
  Repeat,
  TrendingUp,
} from 'lucide-react'
import type { Props } from './types'
import { alertTitles, notificationCenter, type ChannelStatus } from './alerts'
import { money, today } from './model'
import './notifications.css'

const icons = {
  pending: Clock3,
  cash: Landmark,
  shortfall: Landmark,
  card: CreditCard,
  budget: ChartPie,
  release: CalendarClock,
  renew: CalendarClock,
  rate: Clock3,
  plan: Repeat,
  price: TrendingUp,
}
const states = {
  pending: 'In attesa',
  idle: 'Nessun invio necessario',
  failed: 'Invio non riuscito',
  sent: 'Inviato',
  invalid: 'Configurazione non valida',
}
const date = (s: string) => s.split('-').reverse().join('/')

export function AlertBell({ data, page, go }: Props) {
  const day = today()
  const alerts = useMemo(() => notificationCenter(data, day).alerts, [data, day])
  const urgent = alerts.filter((a) => a.severity === 'critical').length
  const label =
    'Avvisi · ' + alerts.length + (urgent ? ', ' + urgent + (urgent === 1 ? ' urgente' : ' urgenti') : '')
  return (
    <button
      className="icon ghost alert-bell"
      data-page="notifications"
      aria-label={label}
      title={label}
      aria-current={page === 'notifications' ? 'page' : undefined}
      onClick={() => go('notifications')}
    >
      <Bell />
      {alerts.length > 0 && <b className={urgent ? 'urgent' : undefined}>{alerts.length}</b>}
    </button>
  )
}
export function Notifications({ data, go, setMonth }: Props) {
  const [filter, choose] = useState('')
  const [settings, load] = useState<ChannelStatus | null>()
  const day = today()
  const { alerts, week, month } = useMemo(() => notificationCenter(data, day), [data, day])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/notifications', { signal: controller.signal })
      .then((r) => r.json())
      .then((j) => load(Array.isArray(j.channels) ? j : null))
      .catch(() => {
        if (!controller.signal.aborted) load(null)
      })
    return () => controller.abort()
  }, [])
  const selected = alerts.filter((a) => !filter || a.kind === filter)
  return (
    <div className="stack alert-center">
      <section className="panel stack">
        <div className="between">
          <h2>Avvisi attivi · {alerts.length}</h2>
          {!!alerts.length && (
            <select aria-label="Tipo di avviso" value={filter} onChange={(e) => choose(e.target.value)}>
              <option value="">Tutti gli avvisi</option>
              {[...new Set(alerts.map((a) => a.kind))].map((k) => (
                <option key={k} value={k}>
                  {alertTitles[k]}
                </option>
              ))}
            </select>
          )}
        </div>
        {!selected.length ? (
          <p role="status">
            {!alerts.length
              ? 'Nessun avviso attivo. I controlli si aggiornano con i dati registrati.'
              : 'Nessun avviso di questo tipo.'}
          </p>
        ) : (
          <div>
            {selected.map((a, i) => {
              const Icon = icons[a.kind]
              return (
                <button
                  key={i}
                  className="alert-action"
                  onClick={() => {
                    setMonth(a.date.slice(0, 7))
                    go(a.page, a.kind === 'pending' ? '@pending' : a.account)
                  }}
                >
                  <span className={'tile alert-' + a.severity}>
                    <Icon />
                  </span>
                  <span>
                    <strong>{a.title ?? alertTitles[a.kind]}</strong>
                    {a.severity === 'critical' && <span className="badge alert-critical">Urgente</span>}
                    <small>{a.label}</small>
                    <small>
                      {a.detail && <span className={a.kind === 'budget' ? 'amount' : ''}>{a.detail} · </span>}
                      {!a.noPrice && date(a.date) + ' · '}
                      {a.action}
                    </small>
                  </span>
                  {a.amount !== undefined && (
                    <b className="amount">
                      {a.kind === 'shortfall' && <small>Mancano</small>}
                      {money(a.amount)}
                      {a.threshold !== undefined && <small>Soglia {money(a.threshold)}</small>}
                    </b>
                  )}
                  <ChevronRight />
                </button>
              )
            })}
          </div>
        )}
        <details>
          <summary>Quali scadenze vengono controllate?</summary>
          <p>
            Per ogni conto, nei prossimi 30 giorni, controlliamo la liquidità libera a fine giornata, esclusi
            i vincoli e le uscite in attesa. Se manca denaro, mostriamo quanto serve per tornare a zero.
            Controlliamo anche gli addebiti delle carte entro 3 giorni, svincoli e rinnovi entro 7 giorni e la
            fine dei tassi entro 15 giorni.
          </p>
          <p>
            Gli avvisi urgenti segnalano denaro che manca su un conto o una spesa già oltre il budget. Se il
            limite viene superato solo contando gli impegni, l’avviso resta una previsione.
          </p>
          <p>
            Gli avvisi includono anche i budget impegnati oltre la soglia, la prima rata PAC da confermare e i
            titoli con prezzo assente o fermo da almeno 5 giorni.
          </p>
        </details>
      </section>
      <div className="grid2">
        {[week, month].map((s, i) => (
          <section className="panel stack" key={i}>
            <div>
              <h2>{i ? 'Mese precedente' : 'Settimana precedente'}</h2>
              <small>
                {date(s.from)} – {date(s.to)} · Consuntivo
              </small>
            </div>
            {s.count ? (
              <div>
                {(
                  [
                    ['Entrate', s.income],
                    ['Spese', s.spending],
                    ['Risparmio', s.income - s.spending],
                  ] as const
                ).map(([label, n]) => (
                  <div className="between" key={label}>
                    {label}
                    <b className="amount">{money(n)}</b>
                  </div>
                ))}
              </div>
            ) : (
              <p>Nessun movimento confermato nel periodo.</p>
            )}
          </section>
        ))}
      </div>
      <section className="panel stack">
        <h2 className="row">
          <Bell />
          Notifiche esterne
        </h2>
        {settings === undefined ? (
          <p>Verifica dei canali…</p>
        ) : settings === null ? (
          <p role="alert">Stato del servizio non disponibile.</p>
        ) : (
          <>
            <p>
              {!settings.enabled
                ? 'Invio disattivato.'
                : !settings.channels.length
                  ? 'Nessun canale configurato.'
                  : settings.amounts
                    ? 'Riepilogo giornaliero con importi.'
                    : 'Riepilogo giornaliero senza importi.'}{' '}
              I canali si configurano sul server.
            </p>
            {settings.enabled &&
              settings.channels.map((c) => (
                <div key={c.name} className="between">
                  <b>{c.name}</b>
                  <span>
                    {states[c.state]}
                    {c.date && ' · ' + date(c.date)}
                  </span>
                </div>
              ))}
            <small>
              Il server controlla l’archivio locale alle 08:00, ora italiana. Gli avvisi della demo restano
              nel browser.
            </small>
          </>
        )}
      </section>
    </div>
  )
}
