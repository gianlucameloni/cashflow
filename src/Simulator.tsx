import { defaultSource } from './defaults'
import { useListOrder } from './ListOrderControl'
import { useMemo, useState } from 'react'
import { ArrowRight, ChartNoAxesCombined, TriangleAlert } from 'lucide-react'
import type { Account, Props } from './types'
import { cents, money, today } from './model'
import { Chart, PrivateInput } from './ui'
import { chartText } from './ReportChart'
import { sum } from './analytics'
import { capacities, forgone, ladder, quote, simulationBase, type Offer } from './simulation'
import './simulator.css'

const date = (key: string) => key.split('-').reverse().join('/')
const signed = (n: number) => (n > 0 ? '+' : '') + money(n)
const initial: Offer = { rate: 3, tax: 26, annualCost: 0.2, fixed: 0, basis: 365 }
const validPercent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100
const validAmount = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 1e13

function Percent({ label, value, update }: { label: string; value: number; update: (n: number) => void }) {
  return (
    <label>
      {label}
      <PrivateInput
        type="number"
        step="any"
        min={0}
        max={100}
        inputMode="decimal"
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => update(e.target.valueAsNumber)}
      />
    </label>
  )
}

function OfferBox({
  title,
  offer,
  update,
  principal,
  start,
  end,
  baseline,
}: {
  title: string
  offer: Offer
  update: (o: Offer) => void
  principal: number
  start: string
  end: string
  baseline: number
}) {
  const valid = [offer.rate, offer.tax, offer.annualCost].every(validPercent) && validAmount(offer.fixed)
  const result = quote(start, end, principal, offer)
  return (
    <section className="panel stack">
      <h3>{title}</h3>
      <div className="grid2">
        <Percent
          label="Tasso annuo lordo (%)"
          value={offer.rate}
          update={(rate) => update({ ...offer, rate })}
        />
        <Percent label="Ritenuta (%)" value={offer.tax} update={(tax) => update({ ...offer, tax })} />
        <Percent
          label="Costi annui sul capitale (%)"
          value={offer.annualCost}
          update={(annualCost) => update({ ...offer, annualCost })}
        />
        <label>
          Costi fissi per vincolo (€)
          <PrivateInput
            type="number"
            inputMode="decimal"
            min={0}
            step=".01"
            value={validAmount(offer.fixed) ? offer.fixed / 100 : ''}
            onChange={(e) => update({ ...offer, fixed: cents(e.target.value) })}
          />
        </label>
      </div>
      <label>
        Base annua
        <select
          value={offer.basis}
          onChange={(e) => update({ ...offer, basis: +e.target.value as 360 | 365 })}
        >
          <option>365</option>
          <option>360</option>
        </select>
      </label>
      {valid ? (
        <div className="sim-total">
          <div className="between">
            Lordo <b className="amount">{money(result.gross)}</b>
          </div>
          <div className="between">
            Ritenuta e costi <b className="amount">{money(result.tax + result.costs)}</b>
          </div>
          <div className="between">
            Netto alla scadenza <b className="amount">{money(result.net)}</b>
          </div>
          <div className="between">
            Differenza rispetto al conto{' '}
            <b className={'amount ' + (result.net < baseline ? 'negative' : 'positive')}>
              {signed(result.net - baseline)}
            </b>
          </div>
        </div>
      ) : (
        <p className="negative">Usa percentuali tra 0 e 100 e importi positivi o nulli.</p>
      )}
    </section>
  )
}

export function Simulator(props: Props) {
  const accounts = props.data.accounts.filter((a) => a.kind !== 'cash' && !a.archived && a.start <= today())
  if (!accounts.length)
    return (
      <section className="panel stack">
        <h2>Quanto posso vincolare?</h2>
        <p>Aggiungi un conto corrente o un conto deposito attivo per simulare la disponibilità.</p>
        <button className="primary" onClick={() => props.go('accounts')}>
          Vai ai conti <ArrowRight />
        </button>
      </section>
    )
  return <Planner {...props} accounts={accounts} />
}

function Planner({ data, accounts }: Props & { accounts: Account[] }) {
  const order = useListOrder()
  const [id, select] = useState(() => defaultSource(data, { date: today(), banks: accounts }))
  const account = accounts.find((a) => a.id === id) ?? accounts[0]
  const [mode, choose] = useState('Ordinario')
  const [margin, pad] = useState('0'),
    [share, budget] = useState(100)
  const [uplift, increase] = useState(10),
    [uncertain, include] = useState(50)
  const [duration, period] = useState(6)
  const [principal, amount] = useState('')
  const [view, change] = useState('Disponibilità')
  const [a, setA] = useState(initial),
    [b, setB] = useState({ ...initial, rate: 3.5 })
  const [parts, divide] = useState(3)
  const [tiers, adjust] = useState<Record<number, number>>({})
  const now = today()
  const base = useMemo(() => simulationBase(data, account.id, now), [data, account.id, now])
  const scenario = {
    margin: cents(margin),
    budgetShare: share,
    uplift: mode === 'Ordinario' ? 0 : mode === 'Prudente' ? 10 : uplift,
    uncertainShare: mode === 'Ordinario' ? 100 : mode === 'Prudente' ? 0 : uncertain,
  }
  const valid =
    validAmount(scenario.margin) && [share, scenario.uplift, scenario.uncertainShare].every(validPercent)
  const plans = capacities(base, account, scenario)
  const plan = plans.find((p) => p.months === duration)!
  const value = principal === '' ? plan.capacity : cents(principal)
  const usable = valid && validAmount(value)
  const baseline = useMemo(
    () => (usable && view !== 'Disponibilità' ? forgone(data, account.id, now, plan.end, value) : 0),
    [data, account.id, now, plan.end, value, usable, view],
  )
  const tooMuch = value > plan.capacity
  const warnings = accounts
    .filter((a) => a.id !== account.id)
    .flatMap((a) => {
      const row = base.rows.find(
        (r) => r.date < plan.end && (r.free?.[a.id] ?? r.balances[a.id]) < (a.min ?? 0),
      )
      return row
        ? [
            <div key={a.id} className="alert row">
              <TriangleAlert />
              {a.name} · sotto soglia il {date(row.date)} anche senza il nuovo vincolo.
            </div>,
          ]
        : []
    })
  const { axisLabel, yAxis, legend } = chartText()
  const count = Math.min(parts, duration)
  const rates = Array.from({ length: count }, (_, i) => tiers[i] ?? a.rate)
  const tranches = ladder(now, duration, value, a, rates)
  const net = sum(tranches, (t) => t.net)
  return (
    <div className="stack sim">
      <section className="panel stack">
        <div className="between">
          <h2>Quanto posso vincolare oggi?</h2>
          <span className="badge">Simulazione temporanea</span>
        </div>
        <div className="grid4">
          <label>
            Conto di partenza
            <select value={account.id} onChange={(e) => select(e.target.value)}>
              {order('accounts', accounts).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Scenario
            <select value={mode} onChange={(e) => choose(e.target.value)}>
              <option>Ordinario</option>
              <option>Prudente</option>
              <option>Personalizzato</option>
            </select>
          </label>
          <label>
            Margine aggiuntivo (€)
            <PrivateInput
              className="amount"
              inputMode="decimal"
              value={margin}
              onChange={(e) => pad(e.target.value)}
            />
          </label>
          <Percent label="Quota dei budget (%)" value={share} update={budget} />
        </div>
        {mode === 'Personalizzato' && (
          <div className="grid2">
            <Percent label="Aumento delle uscite (%)" value={uplift} update={increase} />
            <Percent label="Entrate incerte da includere (%)" value={uncertain} update={include} />
          </div>
        )}
        {valid ? (
          <p>
            Conservo la soglia del conto di{' '}
            <span className="amount">{money(Math.max(0, account.min ?? 0))}</span> più il margine. Includo il{' '}
            {scenario.uncertainShare}% delle entrate previste o stimate e maggioro le uscite del{' '}
            {scenario.uplift}%.
          </p>
        ) : (
          <p className="negative">Inserisci un margine non negativo e percentuali tra 0 e 100.</p>
        )}
        <details>
          <summary>Come funziona la stima</summary>
          <p>
            Il massimo è il minore tra la disponibilità reale di oggi e il saldo libero minimo previsto fino
            alla vigilia della scadenza, meno soglia e margine. Non anticipo svincoli né conteggio futuri
            interessi della giacenza libera sul conto selezionato. Considero gli altri vincoli, i fondi
            virtuali e le rate delle carte alla data di addebito.
          </p>
          <p>
            La maggiorazione riguarda addebiti futuri e uscite incerte di oggi, esclusi giroconti, rettifiche
            e operazioni automatiche dei rendimenti. Le entrate incerte sono singoli movimenti bancari
            previsti o stimati dal giorno corrente. Le soglie degli altri conti sono verificate sul piano di
            base.
          </p>
          <p>
            La quota scelta dei budget familiari residui grava su questo conto. Sottraggo prima tutte le spese
            già registrate o in programma, anche con carta, e distribuisco il resto sui giorni residui.
            Considero il riporto già maturato. I budget mensili hanno precedenza su quelli annuali e le
            sottocategorie su quelle più ampie. Senza budget o con quota zero restano i flussi in archivio.
          </p>
        </details>
      </section>
      {valid && (
        <>
          <div className="sim-periods metric-grid">
            {plans.map((p) => (
              <button
                key={p.months}
                aria-pressed={p.months === duration}
                onClick={() => {
                  period(p.months)
                  adjust({})
                }}
              >
                <span>{p.months === 1 ? '1 mese' : p.months + ' mesi'}</span>
                <strong className="amount">{money(p.capacity)}</strong>
                <small>Minimo il {date(p.minimum.date)}</small>
              </button>
            ))}
          </div>
          {warnings}
          <section className="panel stack">
            <div className="grid2">
              <label>
                Capitale da simulare (€)
                <PrivateInput
                  inputMode="decimal"
                  className="amount"
                  placeholder={(plan.capacity / 100).toFixed(2).replace('.', ',')}
                  value={principal}
                  onChange={(e) => amount(e.target.value)}
                />
              </label>
              <div className="sim-summary">
                <span>Vincolabile fino al {date(plan.end)}</span>
                <strong className="amount">{money(plan.capacity)}</strong>
              </div>
            </div>
            <small>
              Lascia il campo vuoto per usare il massimo stimato. Cambia la durata selezionando una delle
              scadenze.
            </small>
            {!usable ? (
              <p className="negative">Inserisci un importo valido.</p>
            ) : plan.minimum.floor < plan.threshold || tooMuch ? (
              <div className="alert row">
                <TriangleAlert />
                Il {date(plan.minimum.date)} mancherebbero{' '}
                <b className="amount">{money(plan.threshold + value - plan.minimum.floor)}</b> per rispettare
                soglia e margine.
              </div>
            ) : null}
            <div className="row">
              {['Disponibilità', 'Confronto offerte', 'Scadenze progressive'].map((title) => (
                <button key={title} className={title === view ? 'primary' : ''} onClick={() => change(title)}>
                  {title}
                </button>
              ))}
            </div>
            {usable && view === 'Disponibilità' && (
              <>
                <div className="between">
                  <h3>Saldo libero minimo dopo il vincolo · {date(plan.minimum.date)}</h3>
                  <b className="amount">{money(plan.minimum.floor - value)}</b>
                </div>
                <Chart
                  option={{
                    grid: { left: 5, right: 16, top: 15, bottom: 40, containLabel: true },
                    tooltip: { trigger: 'axis', valueFormatter: (v: number) => money(Math.round(v * 100)) },
                    xAxis: {
                      type: 'category',
                      axisLabel,
                      data: plan.points.map((p) => date(p.date)),
                      boundaryGap: false,
                    },
                    yAxis,
                    legend,
                    series: [
                      {
                        name: 'Disponibile',
                        type: 'line',
                        symbol: 'none',
                        data: plan.points.map((p) => (p.floor - value) / 100),
                      },
                      {
                        name: 'Soglia + margine',
                        type: 'line',
                        lineStyle: { type: 'dashed' },
                        symbol: 'none',
                        data: plan.points.map(() => plan.threshold / 100),
                      },
                    ],
                  }}
                />
                <div className="sim-total">
                  <div className="between">
                    Piano di base al minimo <b className="amount">{money(plan.minimum.balance)}</b>
                  </div>
                  <div className="between">
                    Budget residui accantonati <b className="amount">{money(-plan.minimum.budget)}</b>
                  </div>
                  <div className="between">
                    Fondi virtuali <b className="amount">{money(-plan.minimum.funds)}</b>
                  </div>
                  <div className="between">
                    Variazione dello scenario <b className="amount">{money(-plan.minimum.stress)}</b>
                  </div>
                  {plan.minimum.floor < plan.minimum.free && (
                    <div className="between">
                      Limite del saldo reale odierno <b className="amount">{money(base.opening)}</b>
                    </div>
                  )}
                  <div className="between">
                    Soglia e margine <b className="amount">{money(-plan.threshold)}</b>
                  </div>
                </div>
              </>
            )}
            {usable && view !== 'Disponibilità' && (
              <>
                <h3 className="row">
                  <ChartNoAxesCombined />
                  Rendimento del capitale sul conto <span className="amount">{money(baseline)}</span>
                </h3>
                <p>
                  Confronto il conto attuale con lo stesso saldo vincolato a tasso zero, includendo maturato,
                  ritenute, bollo e costi calcolati nel periodo. Per le offerte uso interessi semplici a
                  scadenza, costi annui su 365 giorni e i valori che inserisci qui. Tassi, costi e ritenute
                  iniziali sono esempi da verificare.
                </p>
              </>
            )}
          </section>
          {usable &&
            view === 'Confronto offerte' &&
            (value > 0 ? (
              <div className="grid2">
                <OfferBox
                  title="Offerta A"
                  offer={a}
                  update={setA}
                  principal={value}
                  start={now}
                  end={plan.end}
                  baseline={baseline}
                />
                <OfferBox
                  title="Offerta B"
                  offer={b}
                  update={setB}
                  principal={value}
                  start={now}
                  end={plan.end}
                  baseline={baseline}
                />
              </div>
            ) : (
              <p>Inserisci un capitale positivo per confrontare le offerte.</p>
            ))}
          {usable && view === 'Scadenze progressive' && (
            <section className="panel stack">
              <div className="between">
                <h2>Suddivisione del capitale</h2>
                <label>
                  Numero di vincoli
                  <select
                    value={count}
                    onChange={(e) => {
                      divide(+e.target.value)
                      adjust({})
                    }}
                  >
                    {Array.from({ length: Math.min(duration, 12) }, (_, i) => (
                      <option key={i + 1}>{i + 1}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p>
                Tutti i vincoli iniziano oggi, con importi uguali al centesimo e senza reinvestimento. Uso le
                condizioni dell’offerta A, con costi fissi su ogni quota e tassi modificabili. Il limite di
                importo resta quello prudenziale della durata più lunga.
              </p>
              {duration === 1 && <p>Seleziona almeno tre mesi per avere più scadenze.</p>}
              {value < count || ![a.tax, a.annualCost].every(validPercent) || !validAmount(a.fixed) ? (
                <p>Controlla capitale e costi dell’offerta A.</p>
              ) : (
                <>
                  {tranches.map((t, i) => (
                    <div className="sim-tranche" key={t.end}>
                      <strong>{date(t.end)}</strong>
                      <span>
                        Capitale <b className="amount">{money(t.value)}</b>
                      </span>
                      <Percent
                        label="Tasso lordo (%)"
                        value={rates[i]}
                        update={(v) => adjust({ ...tiers, [i]: v })}
                      />
                      <span>
                        Netto <b className="amount">{validPercent(rates[i]) ? money(t.net) : '—'}</b>
                      </span>
                      <span>
                        Rientrato{' '}
                        <b className="amount">{money(sum(tranches.slice(0, i + 1), (x) => x.value))}</b>
                      </span>
                    </div>
                  ))}
                  {rates.every(validPercent) ? (
                    <div className="sim-total">
                      <div className="between">
                        Interessi netti dopo i costi <b className="amount">{money(net)}</b>
                      </div>
                      <div className="between">
                        Differenza rispetto al conto <b className="amount">{signed(net - baseline)}</b>
                      </div>
                    </div>
                  ) : (
                    <p>Verifica i tassi delle singole quote.</p>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}
