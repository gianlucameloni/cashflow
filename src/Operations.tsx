import { calendarPeriodStart } from './duty'
import { FirstStamp } from './FirstStamp'
import { OrderControl, useListOrder } from './ListOrderControl'
import { DataTable, Pair, Pairs, useView, ViewToggle, type Column } from './DataTable'
import { accountSubtitle } from './accountOptions'
import { BrandColor } from './BrandColor'
import { QuotePicker } from './QuotePicker'
import { listingLabel, type Source } from './listings'
import { earliest } from './monitoring'
import { useState, type FormEvent, type ReactNode } from 'react'
import { FileUp, PencilLine, Plus, Trash2 } from 'lucide-react'
import { DraftActions, Modal, Chart, HelpTip, PrivateInput } from './ui'
import { money, occurrences, today, uid } from './ledger'
import { pretty } from './MoveForm'
import {
  cashMoves,
  defaultGainTaxRate,
  emptyInvest,
  gross,
  type Invest,
  type Trade,
  type Instrument,
  type Plan,
} from './invest'
import { validateInvest } from './investSchema'
import { BrokerImport } from './BrokerImport'
import { decimal } from './brokerParser'
import type { Account, Data, Props } from './types'
import './operations.css'

const titles = {
  portfolios: 'Portafoglio',
  instruments: 'Strumento',
  trades: 'Operazione',
  plans: 'Piano di accumulo',
  quotes: 'Quotazione',
  csv: 'Importa operazioni CSV',
}
const kinds = {
  opening: 'Posizione iniziale',
  buy: 'Acquisto',
  sell: 'Vendita',
  transfer: 'Trasferimento',
  dividend: 'Dividendo',
}
const providers = { manual: 'Manuale', twelve: 'Twelve Data', eodhd: 'EODHD' }
const labels = {
  portfolios: 'Nuovo portafoglio',
  instruments: 'Nuovo strumento',
  trades: 'Nuova operazione',
  plans: 'Nuovo PAC',
  quotes: 'Nuova quotazione',
}
type RelatedChanges = { asset?: string; day?: string; newAccount?: Account }
type Editor = { key: keyof typeof titles; index?: number; plan?: Plan; due?: string; kind?: Trade['kind'] }
const swda: Omit<Instrument, 'id'> = {
  name: 'iShares Core MSCI World UCITS ETF',
  ticker: 'SWDA',
  market: 'XMIL',
  isin: 'IE00B4L5Y983',
  provider: 'manual',
  symbol: 'SWDA',
  assetClass: 'Azionario',
  region: 'Mercati sviluppati',
  distribution: 'acc',
}
const number = (n?: number) =>
  n === undefined ? '' : n.toLocaleString('it-IT', { maximumFractionDigits: 6, useGrouping: false })

function EditorForm({
  invest,
  demo,
  data,
  date,
  editor,
  commit,
  busy,
  close,
}: {
  invest: Invest
  demo?: boolean
  data: Data
  date: string
  editor: Editor
  commit: (next: Invest, related?: RelatedChanges) => void
  busy: boolean
  close: () => void
}) {
  const order = useListOrder()
  const { key, index = -1, plan, due } = editor
  const p = key === 'portfolios' ? invest.portfolios[index] : undefined
  const i = key === 'instruments' ? invest.instruments[index] : undefined
  const t = key === 'trades' ? invest.trades[index] : undefined
  const q = key === 'quotes' ? invest.quotes[index] : undefined
  const a = key === 'plans' ? invest.plans[index] : undefined
  const [kind, choose] = useState<Trade['kind']>(t?.kind ?? editor.kind ?? 'buy')
  const [origin, select] = useState(t?.portfolio ?? plan?.portfolio ?? invest.portfolios[0]?.id)
  const [provider, source] = useState<Instrument['provider']>(i?.provider ?? 'manual')
  const [preset, prefill] = useState(index < 0 && !invest.instruments.some((x) => x.isin === swda.isin))
  const s = i ?? (preset ? swda : undefined)
  const [codes, changeCodes] = useState({
    isin: s?.isin ?? '',
    ticker: s?.ticker ?? '',
    market: s?.market ?? '',
  })
  const [verified, setVerified] = useState<Source | undefined>(i?.provider === 'manual' ? undefined : i)
  const identity = { ...codes, provider }
  const needsTest = key === 'instruments' && provider !== 'manual' && !verified
  function resetPreset(usePreset: boolean) {
    prefill(usePreset)
    source('manual')
    setVerified(undefined)
    changeCodes(
      usePreset
        ? { isin: swda.isin, ticker: swda.ticker, market: swda.market }
        : { isin: '', ticker: '', market: '' },
    )
  }
  const assets = data.assets.filter((x) => !x.debt)
  const holding = key === 'plans' ? a : t
  const fixed = !!plan || (!!t?.plan && key === 'trades')
  const available = data.accounts.filter((x) => !x.archived || x.id === p?.account)
  const banks = available.filter((x) => x.kind !== 'broker')
  const brokers = available.filter((x) => x.kind === 'broker')
  const [brokerName, setBrokerName] = useState('')
  const [brokerColor, setBrokerColor] = useState<string>()
  const [dutyEnabled, setDutyEnabled] = useState(!!p?.duty)
  const [dutyStart, setDutyStart] = useState(p?.duty?.start ?? date)
  const [interval, setIntervalMonths] = useState<3 | 6 | 12>(p?.duty?.interval ?? 12)
  const [chosenStart, setFirstPeriodStart] = useState(p?.duty?.firstPeriodStart)
  const firstDay = calendarPeriodStart(dutyStart, interval)
  const firstPeriodStart =
    chosenStart && chosenStart >= firstDay && chosenStart <= dutyStart ? chosenStart : undefined
  const [portfolioName, setPortfolioName] = useState(p?.name ?? (!invest.portfolios.length ? 'Directa' : ''))
  const [broker, setBroker] = useState(!banks.length || brokers.some((x) => x.id === p?.account))
  const [brokerId, setBrokerId] = useState(
    brokers.find((x) => x.id === p?.account)?.id ?? brokers[0]?.id ?? '',
  )
  const [issue, warn] = useState('')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    warn('')
    const form = new FormData(e.currentTarget)
    const get = (k: string) => String(form.get(k) ?? '').trim()
    const amount = (k: string) => Math.round(decimal(get(k) || '0', 2) * 100)
    const instrument = get('instrument') || plan?.instrument || t?.instrument || ''
    const portfolio = get('portfolio') || plan?.portfolio || t?.portfolio || ''
    const day = get('date')
    const fees = amount('fees')
    const tax = amount('tax')
    const updated = <T,>(items: T[], value: T) => (index < 0 ? [...items, value] : items.with(index, value))
    const next = { ...invest }
    switch (key) {
      case 'portfolios': {
        const name = get('name')
        const newAccount: Account | undefined =
          broker && !brokerId
            ? {
                id: uid(),
                kind: 'broker',
                bank: brokerName.trim() || undefined,
                color: brokerColor,
                name,
                start: get('date'),
                value: amount('cash'),
              }
            : undefined
        if (newAccount && (!Number.isSafeInteger(newAccount.value) || newAccount.value < 0))
          return warn('Inserisci un saldo positivo o zero, con al massimo due decimali.')
        const account = newAccount?.id ?? (broker ? brokerId : get('account'))
        const rate = decimal(get('dutyRate'), 4)
        if (dutyEnabled && !(rate > 0 && rate <= 100))
          return warn('Indica un’aliquota maggiore di zero e fino al 100%, con al massimo quattro decimali.')
        next.portfolios = updated(invest.portfolios, {
          id: p?.id ?? uid(),
          name,
          account,
          duty: dutyEnabled ? { start: dutyStart, rate, interval, firstPeriodStart } : undefined,
        })
        return commit(next, { newAccount })
      }
      case 'instruments': {
        const rate = decimal(get('gainTaxRate'), 2)
        if (!Number.isFinite(rate) || rate < 0 || rate > 100)
          return warn('Inserisci un’aliquota tra 0 e 100 con al massimo due decimali.')
        if (needsTest) return warn('Testa la quotazione prima di salvare.')
        next.instruments = updated<Instrument>(invest.instruments, {
          id: i?.id ?? uid(),
          name: get('name'),
          ...codes,
          assetClass: get('assetClass'),
          region: get('region'),
          provider,
          symbol: verified?.symbol ?? '',
          quoteMarket: verified?.quoteMarket,
          distribution: get('distribution') === 'acc' ? 'acc' : 'dist',
          gainTaxRate: rate,
          ter: get('ter') ? decimal(get('ter')) : undefined,
        })
        break
      }
      case 'quotes':
        next.quotes = updated(invest.quotes, {
          instrument,
          date: day,
          price: decimal(get('price')),
          source: 'manual',
        })
        break
      case 'plans':
        next.plans = updated(invest.plans, {
          id: a?.id ?? uid(),
          instrument,
          portfolio,
          start: get('start'),
          end: get('end') || undefined,
          amount: amount('amount'),
          fees,
          skip: a?.skip,
        })
        break
      case 'trades':
        if (kind === 'transfer' && invest.portfolios.length < 2)
          return warn('Crea un secondo portafoglio prima di trasferire le quote.')
        next.trades = updated<Trade>(invest.trades, {
          id: t?.id ?? uid(),
          instrument,
          portfolio,
          date: day,
          kind,
          settlement: kind === 'opening' ? undefined : get('settlement') || undefined,
          quantity: kind === 'dividend' ? 0 : decimal(get('quantity')),
          price: kind === 'transfer' ? 0 : decimal(get('price'), kind === 'dividend' ? 2 : 6),
          fees,
          tax,
          to: get('to') || undefined,
          plan: plan?.id ?? t?.plan,
          due: due ?? t?.due,
        })
        break
    }
    commit(next, { asset: get('asset'), day })
  }
  const field = (label: string, name: string, value?: string, required = true, type = 'text') => (
    <label>
      {label}
      <input
        required={required}
        type={type}
        name={name}
        defaultValue={value}
        max={name === 'date' ? today() : undefined}
      />
    </label>
  )
  const identifier = (label: string, name: keyof typeof codes) => (
    <label>
      {label}
      <input
        required
        name={name}
        value={codes[name]}
        onChange={(e) => {
          const value = e.target.value.trim().toUpperCase()
          if (codes[name] !== value) {
            changeCodes({ ...codes, [name]: value })
            setVerified(undefined)
          }
        }}
      />
    </label>
  )
  const num = (label: string, name: string, value?: number, required = true) => (
    <label>
      {label}
      <PrivateInput
        inputMode="decimal"
        name={name}
        required={required}
        placeholder="0,00"
        defaultValue={number(value)}
      />
    </label>
  )
  const cost = (name: string, label: string, n = 0) => num(label + ' (€)', name, n / 100, false)
  const destinations = invest.portfolios.filter((x) => x.id !== origin)
  return (
    <form className="fin-stack" onSubmit={submit}>
      {key === 'portfolios' && (
        <>
          <label>
            Nome
            <input
              required
              name="name"
              value={portfolioName}
              onChange={(e) => setPortfolioName(e.target.value)}
            />
          </label>
          <label>
            Dove si trova la liquidità?
            <select
              value={broker ? 'broker' : 'bank'}
              onChange={(e) => setBroker(e.target.value === 'broker')}
            >
              <option value="bank" disabled={!banks.length}>
                In un conto esistente
              </option>
              <option value="broker">Presso il broker</option>
            </select>
          </label>
          {!broker ? (
            <>
              <label>
                Conto di regolamento
                <select name="account" defaultValue={p?.account ?? banks[0]?.id}>
                  {order('accounts', banks).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <small>
                Acquisti e vendite passano da questo conto. Il saldo resta fuori dal totale del portafoglio.
                Se il conto è dedicato al broker, scegli la tipologia «Conto broker» in Conti.
              </small>
            </>
          ) : (
            <>
              {!!brokers.length && (
                <label>
                  Conto broker
                  <select value={brokerId} onChange={(e) => setBrokerId(e.target.value)}>
                    {order('accounts', brokers).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                    <option value="">Crea un nuovo conto broker</option>
                  </select>
                </label>
              )}
              {!brokerId && (
                <>
                  <label>
                    Broker (facoltativo)
                    <input value={brokerName} onChange={(e) => setBrokerName(e.target.value)} />
                  </label>
                  <BrandColor
                    color={brokerColor}
                    hints={[portfolioName, brokerName]}
                    group="Broker"
                    set={setBrokerColor}
                  />
                  {num('Saldo iniziale del broker (€)', 'cash', 0)}
                  {field('Data saldo iniziale', 'date', date, true, 'date')}
                  <small>
                    Verrà creato un conto con il nome del portafoglio. Indica solo il denaro già presso il
                    broker, senza il valore dei titoli. Registra i versamenti successivi come giroconti.
                  </small>
                </>
              )}
              {brokerId && (
                <small>
                  Il saldo del conto broker è già registrato. Nel totale degli investimenti viene incluso una
                  sola volta.
                </small>
              )}
            </>
          )}
          <label className="row">
            <input type="checkbox" checked={dutyEnabled} onChange={(e) => setDutyEnabled(e.target.checked)} />{' '}
            Bollo sul portafoglio titoli
          </label>
          {dutyEnabled && (
            <>
              <label>
                Decorrenza del bollo
                <input
                  type="date"
                  required
                  value={dutyStart}
                  onChange={(e) => {
                    setDutyStart(e.target.value)
                  }}
                />
              </label>
              {num('Aliquota annua del bollo (%)', 'dutyRate', p?.duty?.rate ?? 0.2)}
              <label>
                Periodicità del bollo
                <select
                  value={interval}
                  onChange={(e) => {
                    const months = Number(e.target.value)
                    setIntervalMonths(months === 3 || months === 6 ? months : 12)
                  }}
                >
                  <option value="3">Trimestrale</option>
                  <option value="6">Semestrale</option>
                  <option value="12">Annuale</option>
                </select>
              </label>
              {firstDay < dutyStart && (
                <FirstStamp
                  portfolio
                  item={{ start: dutyStart, firstPeriodStart }}
                  earliest={firstDay}
                  editing={p?.duty?.start === dutyStart && p.duty.interval === interval}
                  patch={(change) => setFirstPeriodStart(change.firstPeriodStart)}
                />
              )}
              <small>
                A fine periodo il bollo si calcola sui soli titoli, in proporzione ai giorni. L’addebito
                riduce la liquidità del conto collegato.
              </small>
            </>
          )}
          {p?.duty && (
            <small>
              Modificare o disattivare il profilo ricalcola anche le stime passate. I movimenti registrati
              restano nello storico.
            </small>
          )}
          {p && <small>Cambiando conto sposterai anche i movimenti storici del portafoglio.</small>}
        </>
      )}
      {key === 'instruments' && (
        <>
          {!i && (
            <div className="row">
              <button type="button" aria-pressed={preset} onClick={() => resetPreset(true)}>
                SWDA · Milano
              </button>
              <button type="button" aria-pressed={!preset} onClick={() => resetPreset(false)}>
                Altro strumento
              </button>
            </div>
          )}
          <div className="fin-fields" key={String(preset)}>
            <div className="fin-wide">{field('Nome', 'name', s?.name)}</div>
            {identifier('ISIN', 'isin')}
            {identifier('Ticker', 'ticker')}
            {identifier('Mercato (MIC)', 'market')}
            <label>
              Proventi
              <select name="distribution" defaultValue={s?.distribution}>
                <option value="acc">Accumulazione</option>
                <option value="dist">Distribuzione</option>
              </select>
            </label>
            {field('Classe di attività', 'assetClass', s?.assetClass)}
            {field('Area geografica', 'region', s?.region)}
            {num('TER (%) · Facoltativo', 'ter', s?.ter, false)}
            {num('Aliquota sulle plusvalenze (%)', 'gainTaxRate', s?.gainTaxRate ?? defaultGainTaxRate)}
            <div className="row fin-wide">
              <small>Solo per la stima in Patrimonio netto.</small>
              <HelpTip label="Aliquota sulle plusvalenze">
                Imposta l’aliquota effettiva per questo strumento, anche se agevolata. Con il 26% su 100 € di
                guadagno la stima è 26 €. Con zero escludi l’imposta. L’aliquota vale per tutte le date
                simulate e lascia invariate le imposte registrate.
              </HelpTip>
            </div>
            <label className="fin-wide">
              Fonte quotazioni
              <select
                value={provider}
                onChange={(e) => {
                  source(e.target.value as Instrument['provider'])
                  setVerified(undefined)
                }}
              >
                {Object.entries(providers).map(([v, n]) => (
                  <option key={v} value={v} disabled={demo && v !== 'manual'}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {demo ? (
            <small>La demo usa solo prezzi di esempio.</small>
          ) : provider !== 'manual' ? (
            <QuotePicker
              key={JSON.stringify(identity)}
              identity={identity}
              current={i && i.provider === provider ? i : undefined}
              onChange={(listing) => setVerified(listing ? { ...identity, ...listing } : undefined)}
            />
          ) : (
            <small>
              Puoi inserire i prezzi in euro in Quotazioni o scegliere un fornitore configurato sul server.
            </small>
          )}
        </>
      )}
      {key === 'trades' && !fixed && !editor.kind && (
        <label>
          Tipo di operazione
          <select value={kind} onChange={(e) => choose(e.target.value as Trade['kind'])}>
            {Object.entries(kinds).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
      {(key === 'trades' || key === 'plans' || key === 'quotes') && (
        <div className="fin-fields">
          {key !== 'quotes' && (
            <label>
              Portafoglio
              <select
                name="portfolio"
                disabled={fixed}
                defaultValue={holding?.portfolio ?? plan?.portfolio ?? invest.portfolios[0]?.id}
                onChange={(e) => select(e.target.value)}
              >
                {order('portfolios', invest.portfolios).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Strumento
            <select
              name="instrument"
              disabled={fixed}
              defaultValue={
                (key === 'quotes' ? q?.instrument : (holding?.instrument ?? plan?.instrument)) ??
                invest.instruments[0]?.id
              }
            >
              {order('instruments', invest.instruments).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.ticker} · {x.market}
                </option>
              ))}
            </select>
          </label>
          {key === 'plans' ? (
            <>
              {field('Prima rata', 'start', a?.start ?? date, true, 'date')}
              {field('Ultima data · Facoltativa', 'end', a?.end, false, 'date')}
              {num('Investimento mensile (€)', 'amount', a && a.amount / 100)}
              {cost('fees', 'Commissioni stimate', a?.fees)}
            </>
          ) : (
            field(
              'Data',
              'date',
              (key === 'quotes' ? q?.date : t?.date) ?? (due && due <= today() ? due : date),
              true,
              'date',
            )
          )}
          {key === 'quotes' && num('Prezzo di chiusura (€)', 'price', q?.price)}
          {key === 'trades' && (
            <>
              {kind !== 'opening' &&
                field('Regolamento (facoltativo)', 'settlement', t?.settlement, false, 'date')}
              {kind !== 'dividend' && num('Quantità', 'quantity', t?.quantity)}
              {kind !== 'transfer' ? (
                num(
                  kind === 'dividend'
                    ? 'Dividendo lordo totale (€)'
                    : kind === 'opening'
                      ? 'Prezzo medio di carico (€)'
                      : 'Prezzo unitario (€)',
                  'price',
                  t?.price,
                )
              ) : destinations.length ? (
                <label>
                  Portafoglio di destinazione
                  <select name="to" defaultValue={t?.to ?? destinations[0]?.id}>
                    {order('portfolios', destinations).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p>Crea prima un secondo portafoglio.</p>
              )}
              {kind !== 'opening' && (
                <>
                  {cost('fees', 'Commissioni', t?.fees ?? plan?.fees)}
                  {cost('tax', 'Imposte', t?.tax)}
                </>
              )}
            </>
          )}
        </div>
      )}
      {key === 'quotes' && <small>Le quotazioni inserite o corrette qui vengono salvate come manuali.</small>}
      {fixed && (
        <small>Rata PAC del {pretty((due ?? t?.due)!)} · Inserisci i dati effettivi dell’eseguito.</small>
      )}
      {key === 'trades' && kind === 'opening' && (
        <>
          <small>
            La posizione iniziale non muove liquidità. In assenza di quotazioni il valore coincide con il
            costo.
          </small>
          {!!assets.length && (
            <>
              <label>
                Attività manuale da sostituire
                <select name="asset">
                  <option value="">Nessuna</option>
                  {assets.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <small>
                Per evitare duplicazioni, azzera alla data iniziale solo l’attività che rappresenta questa
                posizione. Lo storico precedente resta invariato. Se annulli l’apertura in seguito, ripristina
                la valutazione a mano.
              </small>
            </>
          )}
        </>
      )}
      <DraftActions error={issue}>
        <button type="button" onClick={close}>
          Annulla
        </button>
        <button className="primary" disabled={busy || needsTest}>
          Salva
        </button>
      </DraftActions>
    </form>
  )
}

function DividendChart({ trades }: { trades: Trade[] }) {
  const payouts = trades.filter((t) => t.kind === 'dividend')
  const years = [...new Set(payouts.map((t) => t.date.slice(0, 4)))].sort().reverse()
  const [selected, select] = useState('')
  const year = years.includes(selected) ? selected : years[0]
  if (!year) return null
  const start = earliest(trades.map((t) => t.date))!
  const skip = start.startsWith(year) ? Number(start.slice(5, 7)) - 1 : 0
  const monthly = Array<number>(12).fill(0)
  for (const t of payouts)
    if (t.date.startsWith(year)) monthly[Number(t.date.slice(5, 7)) - 1] += gross(t) - t.tax - t.fees
  return (
    <div>
      <div className="between">
        <h3>
          Incassato nel {year} · <span className="amount">{money(monthly.reduce((n, m) => n + m, 0))}</span>
        </h3>
        <select aria-label="Anno dividendi" value={year} onChange={(e) => select(e.target.value)}>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </div>
      <Chart
        height={180}
        option={{
          grid: { top: 15, bottom: 25, left: 50, right: 15, containLabel: true },
          tooltip: { trigger: 'axis', valueFormatter: money },
          xAxis: {
            type: 'category',
            data: ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'].slice(
              skip,
            ),
          },
          yAxis: { type: 'value', axisLabel: { formatter: (n: number) => number(n / 100) + ' €' } },
          series: [
            {
              name: 'Dividendi netti',
              type: 'bar',
              barMaxWidth: 36,
              data: monthly.slice(skip),
              itemStyle: { borderRadius: [5, 5, 0, 0] },
            },
          ],
        }}
      />
    </div>
  )
}
type TradeRow = Trade & { index: number; name: string }
function TradeTable({
  section,
  rows,
  portfolio,
  limit,
  actions,
}: {
  section: string
  rows: TradeRow[]
  portfolio: (id: string) => string
  limit: number
  actions: (index: number, name: string) => ReactNode
}) {
  const opening = section === 'opening'
  const dividends = section === 'dividends'
  const cost = (t: Trade) => t.fees + t.tax
  const net = (t: Trade) => gross(t) - cost(t)
  // As in the cards, the amount is gross except for dividends.
  const total = (t: Trade) => (t.kind === 'transfer' ? undefined : t.kind === 'dividend' ? net(t) : gross(t))
  const quantity = (t: Trade) => (t.kind === 'dividend' ? undefined : t.quantity)
  const price = (t: Trade) => (t.kind === 'dividend' || t.kind === 'transfer' ? undefined : t.price)
  const shown = (n: number | undefined, format: (n: number) => string) =>
    n === undefined ? '—' : <span className="amount">{format(n)}</span>
  const sum = (value: (t: Trade) => number) =>
    shown(
      rows.reduce((n, t) => n + value(t), 0),
      money,
    )
  const day: Column<TradeRow> = {
    key: 'date',
    label: 'Data',
    level: 1,
    num: true,
    value: (t) => t.date,
    cell: (t) => pretty(t.date),
  }
  const holder: Column<TradeRow> = {
    key: 'portfolio',
    label: 'Portafoglio',
    level: 3,
    value: (t) => portfolio(t.portfolio),
    cell: (t) => portfolio(t.portfolio) + (t.to ? ' → ' + portfolio(t.to) : ''),
  }
  const columns: Column<TradeRow>[] = dividends
    ? [
        holder,
        day,
        {
          key: 'gross',
          label: 'Lordo',
          level: 2,
          num: true,
          value: gross,
          cell: (t) => shown(gross(t), money),
          total: sum(gross),
        },
        {
          key: 'cost',
          label: 'Imposte e commissioni',
          level: 2,
          num: true,
          value: cost,
          cell: (t) => shown(cost(t), money),
          total: sum(cost),
        },
        {
          key: 'net',
          label: 'Netto',
          level: 0,
          num: true,
          value: net,
          cell: (t) => shown(net(t), money),
          total: sum(net),
        },
      ]
    : [
        ...(opening
          ? []
          : [
              {
                key: 'kind',
                label: 'Operazione',
                level: 2,
                underName: true,
                value: (t) => kinds[t.kind],
                cell: (t) => kinds[t.kind],
              } satisfies Column<TradeRow>,
            ]),
        holder,
        day,
        {
          key: 'quantity',
          label: 'Quote',
          level: 2,
          num: true,
          value: quantity,
          cell: (t) => shown(quantity(t), number),
        },
        {
          key: 'price',
          label: opening ? 'Prezzo medio' : 'Prezzo',
          level: 3,
          num: true,
          value: price,
          cell: (t) => shown(price(t), (n) => number(n) + ' €'),
        },
        ...(opening
          ? []
          : [
              {
                key: 'cost',
                label: 'Costi e imposte',
                level: 3,
                num: true,
                value: cost,
                cell: (t) => shown(cost(t) || undefined, money),
              } satisfies Column<TradeRow>,
            ]),
        {
          key: 'total',
          label: 'Controvalore',
          level: 0,
          num: true,
          value: total,
          cell: (t) => (
            <>
              {shown(total(t), money)}
              {t.kind === 'dividend' && <small> netti</small>}
            </>
          ),
        },
      ]
  return (
    <DataTable
      label={dividends ? 'Dividendi' : opening ? 'Posizioni iniziali' : 'Operazioni'}
      name="Titolo"
      title={(t) => kinds[t.kind] + ' · ' + t.name + ' del ' + pretty(t.date)}
      initial={{ by: 'date', desc: true }}
      limit={limit}
      columns={columns}
      rows={rows}
      footer={rows.length > limit ? 'Totale di ' + rows.length + ' dividendi' : 'Totale'}
      details={(t) => (
        <>
          <Pairs>
            {t.settlement && <Pair label="Regolamento">{pretty(t.settlement)}</Pair>}
            {t.due && <Pair label="Rata PAC">{pretty(t.due)}</Pair>}
            {!!t.fees && !!t.tax && <Pair label="Commissioni">{shown(t.fees, money)}</Pair>}
            {!!t.fees && !!t.tax && <Pair label="Imposte">{shown(t.tax, money)}</Pair>}
          </Pairs>
          {actions(t.index, kinds[t.kind] + ' · ' + t.name)}
        </>
      )}
    />
  )
}

export function Operations(props: Props & { section: string }) {
  const order = useListOrder()
  const { section, data, save } = props
  const viewPage = section === 'instruments' || section === 'dividends' ? section : 'trades'
  const [view, setView] = useView(viewPage)
  const [editor, edit] = useState<Editor>()
  const [error, warn] = useState('')
  const [limit, more] = useState(40)
  const [busy, wait] = useState(false)
  const invest = data.invest ?? emptyInvest()
  const { trades, portfolios, instruments, plans, quotes } = invest
  const accounts = data.accounts
  const instrument = (id: string) => instruments.find((x) => x.id === id)!
  const portfolio = (id: string) => portfolios.find((x) => x.id === id)!
  const ticker = (id: string) => instrument(id).ticker + ' · ' + instrument(id).market
  const show = (next?: Editor) => {
    warn('')
    edit(next)
  }
  const close = () => show()
  async function commit(next: Invest, { asset, day, newAccount }: RelatedChanges = {}) {
    if (busy) return
    const nextAccounts = newAccount ? [...accounts, newAccount] : accounts
    const issue = validateInvest(next, nextAccounts)
    if (issue) return warn(issue)
    let assets = data.assets
    if (asset && day) {
      const x = assets.find((x) => x.id === asset)!
      if (x.history.some((h) => h.date > day))
        return warn('Questa attività ha valutazioni successive. Verificale prima di sostituirla.')
      if (
        !confirm(
          'Azzerare la valutazione di ' +
            x.name +
            ' al ' +
            pretty(day) +
            '? L’eventuale valore di quel giorno sarà sostituito.',
        )
      )
        return
      assets = assets.map((a) =>
        a.id === asset
          ? { ...a, history: [...a.history.filter((h) => h.date !== day), { date: day, value: 0 }] }
          : a,
      )
    }
    wait(true)
    try {
      if (await save({ ...data, accounts: nextAccounts, assets, invest: next })) close()
      else warn('Salvataggio non riuscito. Verifica gli avvisi e riprova.')
    } finally {
      wait(false)
    }
  }
  const opening = section === 'opening',
    dividends = section === 'dividends'
  const key = opening || dividends ? 'trades' : (section as keyof Invest)
  const needed = key === 'trades' || key === 'plans'
  const ready =
    key === 'portfolios' ||
    key === 'instruments' ||
    (!!instruments.length && (!needed || !!portfolios.length))
  const create = (k: keyof Invest, label = labels[k], kind?: Trade['kind']) => (
    <button className="primary" onClick={() => show({ key: k, kind })}>
      <Plus />
      {label}
    </button>
  )
  const actions = (index: number, name: string) => {
    function remove() {
      if (!confirm('Eliminare ' + name + '? I saldi e le valutazioni verranno ricalcolati.')) return
      commit({ ...invest, [key]: invest[key].filter((_, i) => i !== index) })
    }
    return (
      <div className="row">
        <button
          className="icon"
          aria-label={'Modifica ' + name}
          onClick={() => show({ key, index, kind: opening ? 'opening' : dividends ? 'dividend' : undefined })}
        >
          <PencilLine />
        </button>
        <button className="icon" aria-label={'Elimina ' + name} onClick={remove}>
          <Trash2 />
        </button>
      </div>
    )
  }
  const row = (index: number, name: string, details: ReactNode, value?: ReactNode, extra?: ReactNode) => (
    <div key={index} className="broker-row">
      <div className="between">
        <div className="broker-desc">
          <strong>{name}</strong>
          <small>{details}</small>
        </div>
        {value && <b className="amount">{value}</b>}
        {actions(index, name)}
      </div>
      {extra}
    </div>
  )
  const table = (key === 'trades' || key === 'instruments') && view === 'table'
  const lines: ReactNode[] = []
  const ordered = <T extends { date: string }>(xs: T[]) =>
    xs.map((x, index) => ({ x, index })).sort((a, b) => b.x.date.localeCompare(a.x.date) || b.index - a.index)
  let count = 0
  if (key === 'trades') {
    const matching = ordered(trades).filter(({ x }) =>
      opening ? x.kind === 'opening' : dividends ? x.kind === 'dividend' : true,
    )
    count = matching.length
    if (table && count)
      lines.push(
        <TradeTable
          key="table"
          section={opening || dividends ? section : 'trades'}
          rows={matching.map(({ x, index }) => ({ ...x, index, name: ticker(x.instrument) }))}
          portfolio={(id) => portfolio(id).name}
          limit={limit}
          actions={actions}
        />,
      )
    else
      for (const { x: t, index } of matching.slice(0, limit)) {
        lines.push(
          row(
            index,
            kinds[t.kind] + ' · ' + ticker(t.instrument),
            <>
              {portfolio(t.portfolio).name}
              {t.to && ' → ' + portfolio(t.to).name} · {pretty(t.date)}
              {t.settlement && ' · Regolamento ' + pretty(t.settlement)}
              {t.due && ' · PAC del ' + pretty(t.due)}
              <span className="amount">
                {t.kind !== 'dividend' && (
                  <>
                    {' '}
                    · {number(t.quantity)} quote{t.kind !== 'transfer' && ' × ' + number(t.price) + ' €'}
                  </>
                )}
                {!!t.fees && ' · Commissioni ' + money(t.fees)}
                {!!t.tax && ' · Imposte ' + money(t.tax)}
              </span>
            </>,
            t.kind === 'transfer'
              ? null
              : t.kind === 'dividend'
                ? money(gross(t) - t.tax - t.fees) + ' netti'
                : money(gross(t)),
          ),
        )
      }
  }
  if (key === 'quotes') {
    count = quotes.length
    for (const { x: q, index } of ordered(quotes).slice(0, limit))
      lines.push(
        row(
          index,
          ticker(q.instrument),
          pretty(q.date) + ' · ' + (q.source === 'manual' ? 'Manuale' : q.source),
          number(q.price) + ' €',
        ),
      )
  }
  if (key === 'portfolios')
    order('portfolios', portfolios).forEach((p) => {
      const index = portfolios.indexOf(p)
      const account = accounts.find((a) => a.id === p.account)
      lines.push(
        row(
          index,
          p.name,
          account?.kind === 'broker'
            ? accountSubtitle(account) + (account.name === p.name ? '' : ' · ' + account.name)
            : 'Conto di regolamento · ' + account?.name,
          undefined,
          p.duty && (
            <small>
              Bollo titoli · {number(p.duty.rate)}% annuo · ogni {p.duty.interval} mesi · Primo bollo dal{' '}
              {pretty(p.duty.firstPeriodStart ?? p.duty.start)}
            </small>
          ),
        ),
      )
    })
  if (key === 'instruments' && table) {
    const columns: Column<Instrument>[] = [
      { key: 'ticker', label: 'Ticker', by: 'ticker', level: 0, cell: (i) => i.ticker },
      { key: 'market', label: 'Mercato', by: 'market', level: 2, cell: (i) => i.market },
      { key: 'isin', label: 'ISIN', level: 2, cell: (i) => i.isin },
      {
        key: 'assetClass',
        label: 'Classe di attività',
        by: 'assetClass',
        level: 3,
        cell: (i) => i.assetClass,
      },
      { key: 'region', label: 'Area geografica', by: 'region', level: 3, cell: (i) => i.region },
      { key: 'provider', label: 'Fonte prezzi', level: 1, cell: (i) => providers[i.provider] },
    ]
    lines.push(
      <DataTable
        key="table"
        label="Strumenti"
        group="instruments"
        name="Strumento"
        columns={columns}
        rows={order('instruments', instruments)}
        footer=""
        details={(i) => (
          <>
            <Pairs>
              {i.provider !== 'manual' && <Pair label="Quotazione">{listingLabel(i)}</Pair>}
              <Pair label="Proventi">{i.distribution === 'acc' ? 'Accumulazione' : 'Distribuzione'}</Pair>
              {i.ter !== undefined && <Pair label="TER">{number(i.ter)}%</Pair>}
              <Pair label="Aliquota sulle plusvalenze">{number(i.gainTaxRate ?? defaultGainTaxRate)}%</Pair>
            </Pairs>
            {actions(instruments.indexOf(i), ticker(i.id))}
          </>
        )}
      />,
    )
  } else if (key === 'instruments')
    order('instruments', instruments).forEach((i) =>
      lines.push(
        row(
          instruments.indexOf(i),
          ticker(i.id),
          i.name +
            ' · ' +
            i.isin +
            ' · ' +
            providers[i.provider] +
            (i.provider === 'manual' ? '' : ' · ' + listingLabel(i)),
        ),
      ),
    )
  if (key === 'plans') {
    const moves = cashMoves(invest)
    plans.forEach((p, index) => {
      const move = moves.find((m) => m.investId === p.id)!
      const firstOpen = data.closings?.at(-1)?.month
      const due = occurrences(move, p.start, '2199-12-31')
        .filter((d) => !firstOpen || d.slice(0, 7) > firstOpen)
        .slice(0, 3)
      function skip(d: string) {
        const skip = p.skip?.includes(d) ? p.skip.filter((s) => s !== d) : [...(p.skip ?? []), d]
        commit({ ...invest, plans: plans.with(index, { ...p, skip }) })
      }
      lines.push(
        row(
          index,
          ticker(p.instrument) + ' · ' + portfolio(p.portfolio).name,
          <>
            Ogni mese dal {pretty(p.start)}
            {p.end && ' al ' + pretty(p.end)} · Commissioni incluse{' '}
            <span className="amount">{money(p.fees)}</span>
          </>,
          money(p.amount + p.fees),
          <div className="broker-dates">
            {firstOpen && p.start.slice(0, 7) <= firstOpen && (
              <small>Rate fino a {firstOpen} protette dalla chiusura.</small>
            )}
            {!due.length && <small>Nessuna rata da confermare.</small>}
            {due.map((d) => (
              <div key={d} className="between">
                <span>{pretty(d)}</span>
                <div className="row">
                  <button onClick={() => skip(d)}>Salta</button>
                  {d <= today() && (
                    <button onClick={() => show({ key: 'trades', plan: p, due: d, kind: 'buy' })}>
                      Conferma rata
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!!p.skip?.length && (
              <details>
                <summary>Rate saltate ({p.skip.length})</summary>
                <div className="row">
                  {p.skip.map((d) => (
                    <button key={d} onClick={() => skip(d)}>
                      Ripristina {pretty(d)}
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>,
        ),
      )
    })
  }
  const alert = error && (
    <p role="alert" className="negative">
      {error}
    </p>
  )
  return (
    <section className="panel stack broker-list">
      <div className="between">
        <h2>
          {opening
            ? 'Posizioni iniziali'
            : dividends
              ? 'Dividendi netti'
              : key === 'trades'
                ? 'Storico operazioni'
                : key === 'plans'
                  ? 'Piani mensili'
                  : key === 'quotes'
                    ? 'Prezzi di chiusura'
                    : key === 'instruments'
                      ? 'Strumenti in euro'
                      : 'Portafogli e conti'}
        </h2>
        {ready && (
          <div className="row">
            {(key === 'portfolios' || key === 'instruments') && (
              <OrderControl group={key} items={invest[key]} />
            )}
            {(key === 'trades' || key === 'instruments') && !!lines.length && (
              <ViewToggle view={view} change={setView} />
            )}
            {key === 'trades' && !dividends && !opening && (
              <button onClick={() => show({ key: 'csv' })}>
                <FileUp />
                Importa CSV
              </button>
            )}
            {opening
              ? create('trades', 'Posizione iniziale', 'opening')
              : dividends
                ? create('trades', 'Nuovo dividendo', 'dividend')
                : create(key)}
          </div>
        )}
      </div>
      {key === 'plans' && (
        <p>
          Crea un piano per ogni strumento. Le rate restano previsioni finché non confermi l’eseguito. Puoi
          confermarle dal giorno previsto.
        </p>
      )}
      {key === 'trades' && !opening && !dividends && (
        <p>
          Il controvalore è lordo, salvo per i dividendi. Gli acquisti e le vendite aggiornano la liquidità.
          Solo costi e imposte incidono sulle spese.
        </p>
      )}
      {!ready && (
        <div className="stack">
          {needed && !portfolios.length && (
            <div className="between">
              Crea il portafoglio e scegli il conto di liquidità.{create('portfolios')}
            </div>
          )}
          {!instruments.length && (
            <div className="between">Aggiungi lo strumento negoziato in euro.{create('instruments')}</div>
          )}
        </div>
      )}
      {opening && (
        <div className="row">
          {!!portfolios.length && (
            <button onClick={() => show({ key: 'portfolios' })}>Altro portafoglio</button>
          )}
          {!!instruments.length && (
            <button onClick={() => show({ key: 'instruments' })}>Altro strumento</button>
          )}
        </div>
      )}
      {ready && !lines.length && <small>Nessun elemento registrato.</small>}
      {dividends && <DividendChart trades={trades} />}
      {!editor && alert}
      <div>{lines}</div>
      {count > limit && <button onClick={() => more(limit + 40)}>Mostra altri risultati</button>}
      {editor && (
        <Modal
          title={
            editor.key === 'csv'
              ? titles.csv
              : editor.plan
                ? 'Conferma rata PAC'
                : (editor.index === undefined ? 'Aggiungi · ' : 'Modifica · ') +
                  (editor.kind ? kinds[editor.kind] : titles[editor.key])
          }
          onClose={close}
        >
          {editor.key === 'csv' ? (
            <BrokerImport invest={invest} accounts={accounts} save={commit} busy={busy} />
          ) : (
            <EditorForm
              demo={props.demo}
              invest={invest}
              date={props.baselineDate ?? today()}
              editor={editor}
              close={close}
              commit={commit}
              busy={busy}
              data={data}
            />
          )}
          {alert}
        </Modal>
      )}
    </section>
  )
}
