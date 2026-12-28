import { money } from './ledger'
import type { YieldEvent } from './yieldTypes'

const date = (d: string) => d.split('-').reverse().join('/')

export function StampDetails({
  event,
  review,
  expanded = false,
}: {
  event: YieldEvent
  review?: () => void
  expanded?: boolean
}) {
  const parts = event.stampParts
  if (!parts?.length) return null
  return (
    <>
      {parts.some((p) => p.unconfirmed) && (
        <div className="alert">
          Il primo bollo è stimato solo dal {date(parts[0].from)}. Se il deposito era già attivo, verifica il
          periodo.
          {review && (
            <div>
              <button type="button" onClick={review}>
                Verifica in Tassi e costi
              </button>
            </div>
          )}
        </div>
      )}
      <details open={expanded || undefined}>
        <summary>Calcolo del bollo</summary>
        {parts.map((p) => (
          <div key={p.from}>
            <small>
              {date(p.from)} – {date(p.to)} ·{' '}
              {p.rate === undefined
                ? 'Importo annuo'
                : p.securities
                  ? 'Valore dei titoli'
                  : p.average
                    ? 'Giacenza media'
                    : 'Saldo di chiusura'}
            </small>
            {p.atCost && <small>Per i titoli senza quotazione è stato usato il costo di acquisto.</small>}
            <div className="amount">
              {money(Math.round(p.basis))}
              {p.rate !== undefined &&
                ' × ' + p.rate.toLocaleString('it-IT', { maximumFractionDigits: 6 }) + '%'}{' '}
              × {p.days}/{p.yearDays} giorni
            </div>
          </div>
        ))}
        <strong>
          Totale stimato <span className="amount">{money(-event.sum)}</span>
        </strong>
      </details>
    </>
  )
}
