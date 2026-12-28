import { useListOrder } from './ListOrderControl'
import { accountSubtitle } from './accountOptions'
import { brandStyle } from './BrandColor'
import { liquidityWarnings } from './liquidity'
import { cashStart, earliest, observedFrom, wealthStart } from './monitoring'
import { pendingEntries } from './model'
import { book, cents as tradeAmount } from './invest'
import { chartText } from './ReportChart'
import { notificationCenter } from './alerts'
import { Bell } from 'lucide-react'
import { useMemo } from 'react'
import { useWidgets } from './Navigation'
import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ChevronRight,
  Landmark,
  ChartNoAxesCombined,
  Wallet,
  Plus,
  CreditCard,
  CalendarDays,
  TriangleAlert,
} from 'lucide-react'
import type { Data, Props, Row } from './types'
import { project } from './yields'
import { cardAt, onDay, today, money, shift, forecast, entries } from './model'
import { wealthAt, offsetDays, spend, income, sum, splitEntries } from './analytics'
import { Chart, labelDate } from './ui'
export function timeline(data: Data, from: string, to: string, account = '', actual = false) {
  const result: Row[] = []
  if (data.locks?.length || data.rates?.length || data.duties?.length)
    project(data, onDay(to.slice(0, 7), 31), actual)
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shift(m, 1))
    result.push(...forecast(data, m, account, actual).rows.filter((r) => r.date >= from && r.date <= to))
  return result
}
type TrendPoint = {
  axisValueLabel: string
  marker: string
  seriesName: string
  value: number | null
}

function trendTooltip(points: TrendPoint[]) {
  const lines = points.flatMap(({ marker, seriesName, value }) =>
    value !== null && Number.isFinite(value) ? [marker + ' ' + seriesName + '   ' + money(value)] : [],
  )
  return lines.length ? [points[0].axisValueLabel, ...lines].join('\n') : ''
}

export function Trend({
  rows,
  alternative,
  hero = false,
}: {
  rows: Row[]
  alternative?: Row[]
  hero?: boolean
}) {
  const now = today()
  const color = hero ? '#c3dcd9' : '#809293',
    line = hero ? '#72ead2' : '#108675'
  const curve = (name: string, values: (number | null)[], stroke: string, dash = false) => ({
    name,
    type: 'line',
    symbol: values.filter((v) => v !== null).length === 1 ? 'circle' : 'none',
    smooth: 0.22,
    data: values,
    lineStyle: { color: stroke, width: 2.6, type: dash ? 'dashed' : 'solid' },
    itemStyle: { color: stroke },
    areaStyle: {
      color: {
        type: 'linear',
        x: 0,
        y: 0,
        x2: 0,
        y2: 1,
        colorStops: [
          { offset: 0, color: stroke + '66' },
          { offset: 1, color: stroke + '00' },
        ],
      },
    },
  })
  return (
    <Chart
      height={hero ? 208 : 280}
      option={{
        grid: { top: 18, left: 6, right: 25, bottom: 3, containLabel: true },
        tooltip: { trigger: 'axis', formatter: trendTooltip },
        xAxis: {
          type: 'category',
          data: rows.map((r) => labelDate(r.date)),
          boundaryGap: false,
          axisTick: { show: false },
          axisLine: { show: false },
          axisLabel: { color, hideOverlap: true, margin: 14 },
        },
        yAxis: {
          type: 'value',
          scale: true,
          splitNumber: 3,
          axisLabel: {
            color,
            formatter: (n: number) =>
              new Intl.NumberFormat('it-IT', { notation: 'compact', maximumFractionDigits: 1 }).format(
                n / 100,
              ) + ' €',
          },
          splitLine: { lineStyle: { color: hero ? '#ffffff24' : '#829c9e36', type: 'dashed' } },
        },
        series: [
          curve(
            'Saldo',
            rows.map((r) => (r.date <= now ? r.total : null)),
            line,
          ),
          curve(
            'Previsione',
            rows.map((r) => (r.date >= now ? r.total : null)),
            hero ? '#dedb9a' : '#7469db',
            true,
          ),
          ...(alternative
            ? [
                curve(
                  'Simulazione',
                  alternative.map((r) => r.total),
                  '#eb8247',
                ),
              ]
            : []),
        ],
      }}
    />
  )
}
export function Warning({ rows, data }: { rows: Row[]; data: Data }) {
  const alerts = data.accounts.flatMap((a) =>
    liquidityWarnings(a, rows).map((w) => (
      <div key={a.id + w.date} className="alert row">
        <TriangleAlert />
        {a.name} · {labelDate(w.date)} ·{' '}
        {w.shortfall ? (
          <span>
            Liquidità insufficiente. Mancano <strong className="amount">{money(-w.free)}</strong>
            {w.detail && ' · ' + w.detail}
          </span>
        ) : (
          <span>
            Liquidità libera <strong className="amount">{money(w.free)}</strong> sotto la soglia di{' '}
            <span className="amount">{money(a.min ?? 0)}</span>
          </span>
        )}
      </div>
    )),
  )
  return <>{alerts}</>
}
export function Dashboard({
  data,
  go,
  showDemo,
  openDay,
}: Props & { showDemo: () => void; openDay: (date: string) => void }) {
  const order = useListOrder()
  const { visible, controls } = useWidgets()
  const alerts = useMemo(() => notificationCenter(data).alerts, [data, today()])
  const urgent = alerts.filter((a) => a.severity === 'critical').length
  const [range, setRange] = useState(90)
  const now = today(),
    m = now.slice(0, 7),
    actual = forecast(data, m, '', true).rows[+now.slice(-2) - 1]
  if (!data.accounts.length && !data.assets.length)
    return (
      <div className="stack">
        <section className="hero welcome">
          <div>
            <small>INIZIA DA QUI</small>
            <h2>
              Le tue finanze,
              <br />
              giorno per giorno.
            </h2>
            <p>
              Inserisci il saldo di un conto per iniziare. Puoi anche esplorare Cashflow con dati di esempio,
              separati dai tuoi.
            </p>
            <div className="row">
              <button onClick={() => go('baseline')}>
                Configura situazione iniziale <ArrowRight />
              </button>
              <button className="light" onClick={() => go('accounts')}>
                <Plus />
                Aggiungi conto
              </button>
              <button className="light" onClick={showDemo}>
                Esplora la demo <ArrowRight />
              </button>
            </div>
          </div>
          <div className="illustration" aria-hidden="true">
            <div className="bankcard">
              <strong>Cashflow</strong>
              <CreditCard />
              <b>••••　••••　••••　4928</b>
            </div>
            <div className="bankcard front">
              <strong>Cashflow</strong>
              <Landmark />
              <b>••••　••••　••••　0126</b>
            </div>
          </div>
        </section>
        <div className="grid3">
          {(
            [
              ['calendar', CalendarDays, 'Calendario', 'Controlla addebiti, scadenze e saldi futuri.'],
              ['budget', Wallet, 'Budget', 'Pianifica le spese e segui i progressi.'],
              ['wealth', ChartNoAxesCombined, 'Patrimonio', 'Tieni insieme liquidità, beni e debiti.'],
            ] as const
          ).map(([page, Icon, title, text]) => (
            <button key={page} className="panel intro" onClick={() => go(page)}>
              <span className="tile">
                <Icon />
              </span>
              <h2>
                {title} <ArrowRight />
              </h2>
              <p>{text}</p>
            </button>
          ))}
        </div>
      </div>
    )
  const history = entries(data, '1900-01-01', now).filter((e) => e.item.status !== 'planned')
  const items = splitEntries(history.filter((e) => e.date.startsWith(m)))
  const inc = sum(items, income),
    exp = sum(items, spend)
  function resultAt(date: string) {
    const positions = book(data.invest!, date)
    if (positions.some((p) => p.quantity && !p.quoteDate)) return
    return sum(positions, (p) => p.value - p.cost + p.realized)
  }
  function gain(month: string) {
    const from = month + '-01',
      to = month === m ? now : onDay(month, 31)
    const start = resultAt(offsetDays(from, -1)),
      end = resultAt(to)
    if (start === undefined || end === undefined) return null
    let result = end - start
    // Exclude unrealized gains already present when tracking starts.
    for (const t of data.invest!.trades) {
      if (t.kind !== 'opening' || t.date < from || t.date > to) continue
      const p = book(data.invest!, t.date).find(
        (p) => p.instrument === t.instrument && p.portfolio === t.portfolio,
      )
      if (!p?.quoteDate) return null
      result -= tradeAmount(t.quantity, p.price) - tradeAmount(t.quantity, t.price)
    }
    return result / 100
  }
  const start = cashStart(data)
  const investmentStart = earliest(data.invest?.trades.map((t) => t.date) ?? [])
  const months = Array.from({ length: 6 }, (_, i) => shift(m, i - 5)).filter(
    (month) => start && month >= start.slice(0, 7),
  )
  const gains = months.map((month) =>
    investmentStart && month >= investmentStart.slice(0, 7) ? gain(month) : null,
  )
  const currentGain = gains.at(-1)
  const requested = offsetDays(now, -Math.floor(range * 0.65))
  const first = observedFrom(requested, start)
  const savings = months.map(
    (month) =>
      sum(splitEntries(history.filter((e) => e.date.startsWith(month))), (e) => income(e) - spend(e)) / 100,
  )
  const { legend, axisLabel, yAxis } = chartText()
  const wealth = wealthAt(data.assets, actual, history, data.invest)
  const rows = [
    ...timeline(data, first, now, '', true),
    ...timeline(data, observedFrom(offsetDays(now, 1), start), offsetDays(now, Math.ceil(range * 0.35))),
  ]
  const future = timeline(data, now, offsetDays(now, 45))
  const events = future
    .flatMap((r) => r.events)
    .filter((e) => e.date > now && !e.entry?.item.to)
    .slice(0, 5)
  const end = forecast(data, m).rows.at(-1)!
  const pending = pendingEntries(data, now)
  const locked = Object.values(actual.locked ?? {}).reduce((n, x) => n + x, 0)
  const yields = visible('cash') && !!(data.locks?.length || data.rates?.length || data.duties?.length)
  const liquidity = (yields || !!pending.length || !!actual.transit) && (
    <div className="liquidity">
      <span>
        Libera <b className="amount">{money(actual.available ?? actual.total)}</b>
      </span>
      {yields && (
        <>
          <span>
            Vincolata <b className="amount">{money(locked)}</b>
          </span>
          <span>
            Interessi netti da incassare <b className="amount">{money(actual.accrued ?? 0)}</b>
          </span>
        </>
      )}
      {!!actual.transit && (
        <span>
          In transito <b className="amount">{money(actual.transit)}</b>
        </span>
      )}
      {!!pending.length && (
        <button onClick={() => go('moves', '@pending')}>
          {pending.length} {pending.length === 1 ? 'operazione' : 'operazioni'} in attesa <ArrowRight />
        </button>
      )}
      {yields && (
        <button onClick={() => go('returns')}>
          Rendimenti <ArrowRight />
        </button>
      )}
      <small>Oggi · libera da vincoli e uscite in attesa, prima del saldo carte</small>
    </div>
  )
  const lastMonth = shift(m, -1)
  const since = wealthStart(data)
  const change =
    since && lastMonth >= since.slice(0, 7)
      ? wealth.net -
        wealthAt(data.assets, forecast(data, lastMonth, '', true).rows.at(-1)!, history, data.invest).net
      : undefined
  const saved = inc - exp
  const period = labelDate(m + '-01', { month: 'long', year: 'numeric' })
  return (
    <div className="stack">
      <Warning rows={future} data={data} />
      <div className="between">
        <button className="ghost" onClick={() => go('notifications')}>
          <Bell />
          Avvisi · {alerts.length}
          {urgent > 0 && (
            <strong className="negative">
              {urgent} {urgent === 1 ? 'urgente' : 'urgenti'}
            </strong>
          )}
        </button>
        {controls}
      </div>
      {visible('numbers') && (
        <div className="grid4 totals metric-grid">
          {(
            [
              [
                'Patrimonio netto',
                money(wealth.net),
                change === undefined
                  ? 'Oggi'
                  : (change > 0 ? '+' : '') + money(change) + ' da fine mese scorso',
                Landmark,
                'wealth',
                'purple',
              ],
              ['Entrate del mese', money(inc), period, ArrowDownLeft, 'reports', 'mint'],
              ['Spese del mese', money(exp), period, ArrowUpRight, 'reports', 'pink'],
              [
                'Risparmio',
                (saved > 0 ? '+' : '') + money(saved),
                inc > 0
                  ? (saved / inc).toLocaleString('it-IT', { style: 'percent', maximumFractionDigits: 1 }) +
                    ' delle entrate'
                  : period,
                Wallet,
                'budget',
                'gold',
              ],
            ] as const
          ).map(([label, value, detail, Icon, page, tone]) => (
            <button key={label} className="panel kpi" onClick={() => go(page)}>
              <span className="row">
                <i className={'tile ' + tone}>
                  <Icon />
                </i>
                {label}
              </span>
              <b className="amount">{value}</b>
              <small className={detail === period ? 'cap' : 'amount'}>{detail}</small>
            </button>
          ))}
        </div>
      )}
      {!visible('trend') && liquidity && <section className="panel">{liquidity}</section>}
      <div className="dashboard">
        {visible('trend') && (
          <section className="hero">
            <div className="between">
              <span>Liquidità totale</span>
              <div className="switcher">
                {[30, 90, 180, 365].map((n, i) => (
                  <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>
                    {['1M', '3M', '6M', '1A'][i]}
                  </button>
                ))}
              </div>
            </div>
            <strong className="big amount">{money(actual.total)}</strong>
            {liquidity}
            <div className="legend row">
              <span>Saldo effettivo</span>
              <span>Previsione</span>
            </div>
            {start && rows.length ? (
              <>
                {first > requested && (
                  <small>
                    Monitoraggio dal {labelDate(first, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </small>
                )}
                <Trend hero rows={rows} />
              </>
            ) : (
              <p>Nessun conto attivo nel periodo.</p>
            )}
            <button className="light" onClick={() => go('forecast')}>
              Saldo a fine mese <b className="amount">{money(end.total)}</b>
              <ArrowRight />
            </button>
          </section>
        )}
        {visible('accounts') && (
          <section className="panel">
            <div className="between">
              <h2>I miei conti</h2>
              <button className="ghost icon" aria-label="Vedi conti" onClick={() => go('accounts')}>
                <ArrowRight />
              </button>
            </div>
            {order('accounts', data.accounts)
              .filter((a) => !a.archived)
              .map((a) => (
                <button className="lineitem" key={a.id} onClick={() => go('accounts', a.id)}>
                  <i className="tile brand-tile" style={brandStyle(a.color)}>
                    <Landmark />
                  </i>
                  <span>
                    {a.name}
                    <small>{accountSubtitle(a)}</small>
                    {actual.pending?.[a.id] && (
                      <small>
                        Disponibile <b className="amount">{money(actual.free![a.id])}</b> · Contabile
                      </small>
                    )}
                  </span>
                  <b className="amount">{money(actual.balances[a.id])}</b>
                </button>
              ))}
            <div className="between separated">
              <h2>Carte di credito</h2>
              <button className="ghost icon" aria-label="Vedi carte" onClick={() => go('cards')}>
                <ArrowRight />
              </button>
            </div>
            {order('cards', data.cards)
              .filter((c) => !c.archived)
              .map((c) => (
                <button className="lineitem" key={c.id} onClick={() => go('cards')}>
                  <i className="tile purple">
                    <CreditCard />
                  </i>
                  <span>
                    {c.name}
                    <small>{c.last4 ? '•••• ' + c.last4 : 'Chiusura il ' + cardAt(c, now).close}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            <div className="between muted">
              Disponibilità libera netta{' '}
              <b className="amount">{money((actual.available ?? actual.total) - actual.cardDebt)}</b>
            </div>
          </section>
        )}
        {visible('upcoming') && (
          <section className="panel">
            <div className="between">
              <h2>Prossime scadenze</h2>
              <button className="ghost" onClick={() => go('calendar')}>
                Calendario <ArrowRight />
              </button>
            </div>
            {!events.length && <p>Nessun addebito o accredito nei prossimi 45 giorni.</p>}
            {events.map((e, i) => (
              <button key={i} className="lineitem" onClick={() => openDay(e.date)}>
                <i className="datebox">{labelDate(e.date)}</i>
                <span>
                  {e.name}
                  <small>{data.accounts.find((a) => a.id === e.account)?.name}</small>
                </span>
                <b className={'amount ' + (e.sum > 0 ? 'positive' : '')}>
                  {money(e.sum || e.yieldEvent?.sum || 0)}
                </b>
              </button>
            ))}
          </section>
        )}
        {visible('spending') && (
          <section className="panel">
            <div className="between">
              <h2>Spese del mese</h2>
              <button className="ghost icon" aria-label="Analisi spese" onClick={() => go('reports')}>
                <ArrowRight />
              </button>
            </div>
            {!exp ? (
              <p>Le spese confermate appariranno qui.</p>
            ) : (
              <Chart
                height={250}
                option={{
                  tooltip: { trigger: 'item', valueFormatter: money },
                  legend: { bottom: 0 },
                  series: [
                    {
                      type: 'pie',
                      center: ['50%', '39%'],
                      radius: ['45%', '68%'],
                      itemStyle: { borderRadius: 5 },
                      padAngle: 2,
                      label: { show: false },
                      data: [...new Set(items.map((e) => e.item.category))]
                        .map((name) => ({
                          name,
                          value: sum(
                            items.filter((e) => e.item.category === name),
                            spend,
                          ),
                        }))
                        .filter((s) => s.value > 0),
                    },
                  ],
                }}
              />
            )}
          </section>
        )}
      </div>
      {visible('growth') && investmentStart && investmentStart <= now && (
        <section className="panel stack">
          <div className="between" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2>Risparmio e titoli</h2>
              <small>Da inizio mese · Dividendi e costi nel risparmio</small>
            </div>
            <span>
              Risparmio <b className="amount">{money(inc - exp)}</b>
            </span>
            <span>
              Risultato lordo titoli{' '}
              <b className="amount">
                {currentGain == null ? 'Dati insufficienti' : money(currentGain * 100)}
              </b>
            </span>
            <button onClick={() => go('investments')}>
              Portafogli <ArrowRight />
            </button>
          </div>
          <Chart
            height={200}
            option={{
              legend,
              yAxis,
              grid: { left: 4, right: 10, top: 10, bottom: 40, containLabel: true },
              tooltip: {
                trigger: 'axis',
                valueFormatter: (x: number | null) => (x === null ? '—' : money(x * 100)),
              },
              xAxis: {
                type: 'category',
                axisLabel,
                data: months.map((month) => labelDate(month + '-01', { month: 'short' })),
              },
              series: [
                { name: 'Risparmio', type: 'bar', data: savings, barMaxWidth: 28 },
                { name: 'Titoli', type: 'bar', data: gains, barMaxWidth: 28 },
              ],
            }}
          />
          {gains.some(
            (v, i) => v === null && investmentStart && months[i] >= investmentStart.slice(0, 7),
          ) && (
            <small>Alcune quotazioni mancano. Il risultato dei titoli è omesso nei mesi interessati.</small>
          )}
        </section>
      )}
    </div>
  )
}
