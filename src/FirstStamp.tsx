import { HelpTip } from './ui'
const date = (s: string) => s.split('-').reverse().join('/')

export function FirstStamp({
  item,
  earliest,
  patch,
  editing,
  portfolio = false,
}: {
  portfolio?: boolean
  item: { start: string; firstPeriodStart?: string }
  earliest: string
  patch: (d: { firstPeriodStart?: string }) => void
  editing: boolean
}) {
  return (
    <section className="cf-details stack">
      <strong>
        Primo periodo di bollo
        <HelpTip label="Primo periodo di bollo">
          {portfolio ? (
            'Se il broker rendiconta anche giorni precedenti al monitoraggio, indica il primo giorno rendicontato. Il valore dei titoli resta quello di fine periodo.'
          ) : (
            <>
              Se hai iniziato a monitorare il conto a dicembre ma la banca rendiconta tutto l’anno, usa il 1°
              gennaio. Se il deposito è stato aperto a metà periodo, indica il primo giorno rendicontato dalla
              banca. Il saldo iniziale e le operazioni precedenti restano invariati.
            </>
          )}
        </HelpTip>
      </strong>
      <label>
        Inizio del primo periodo di bollo
        <input
          type="date"
          min={earliest}
          max={item.start}
          required={!editing}
          value={item.firstPeriodStart ?? ''}
          onChange={(e) => patch({ firstPeriodStart: e.target.value || undefined })}
        />
      </label>
      <div className="row">
        <button type="button" onClick={() => patch({ firstPeriodStart: earliest })}>
          Intero periodo dal {date(earliest)}
        </button>
        <button type="button" onClick={() => patch({ firstPeriodStart: item.start })}>
          Dalla decorrenza del {date(item.start)}
        </button>
      </div>
      <small>
        {editing &&
          !item.firstPeriodStart &&
          'Senza una scelta, il calcolo parte dal ' + date(item.start) + '. '}
        La data riguarda solo il primo bollo. Il saldo iniziale e le operazioni restano invariati.
      </small>
    </section>
  )
}
