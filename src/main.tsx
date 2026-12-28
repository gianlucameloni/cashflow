import { useEffect, useState, useRef } from 'react'
import { afterLayers, navigateTo } from './mobile'
import { createRoot } from 'react-dom/client'
import {
  TrendingUp,
  Percent,
  LockKeyhole,
  Coins,
  Clock3,
  CalendarClock,
  Calculator,
  LayoutDashboard,
  CalendarDays,
  ChartSpline,
  Landmark,
  CreditCard,
  ArrowRightLeft,
  Repeat,
  Target,
  ChartPie,
  Store,
  Receipt,
  Wallet,
  Plus,
  Menu,
  PanelLeft,
  EyeOff,
  Eye,
  Sun,
  Moon,
  Tags,
  Settings,
  Layers,
  ChartColumn,
  ShieldCheck,
  Flag,
  CalendarCheck,
  X,
} from 'lucide-react'
import type { Data, Props } from './types'
import { ListOrderProvider } from './ListOrderControl'
import { demo } from './demo'
import { today } from './model'
import { schema, validate } from './schema'
import { Operations } from './Operations'
import { Investments, SyncQuotes } from './Investments'
import { Performance, Rebalance } from './Performance'
import { Navigation, type Action } from './Navigation'
import { Maintenance } from './Maintenance'
import { Notifications } from './Notifications'
import { Reserves } from './Reserves'
import { Reconciliation } from './Reconciliation'
import { Trends } from './Trends'
import { Bell, ArchiveRestore, Scale, PiggyBank, Gauge } from 'lucide-react'
import { Dashboard } from './Dashboard'
import { Calendar } from './Calendar'
import { Booking } from './Booking'
import { Finance } from './Finance'
import { MoveForm } from './MoveForm'
import { Insights } from './Insights'
import { Tools } from './Import'
import { labelDate, Modal, ScreenContext } from './ui'
import { Returns } from './Returns'
import { Simulator } from './Simulator'
import { Terms } from './Terms'
import { Baseline } from './Baseline'
import { Periods, BlockedChange } from './Periods'
import { checkClosingUpdate, ClosedHistoryError, lastClosed } from './closing'
import './style.css'

const pages = [
  ['home', 'Dashboard', LayoutDashboard, 'Panoramica'],
  ['calendar', 'Calendario', CalendarDays],
  ['forecast', 'Previsioni', ChartSpline],
  ['notifications', 'Centro notifiche', Bell],
  ['accounts', 'Conti', Landmark, 'Finanze'],
  ['cards', 'Carte di credito', CreditCard],
  ['moves', 'Movimenti', ArrowRightLeft],
  ['recurring', 'Ricorrenze', Repeat],
  ['reconcile', 'Riconciliazione', Scale],
  ['budget', 'Budget', Wallet, 'Pianificazione'],
  ['goals', 'Obiettivi', Target],
  ['funds', 'Fondi virtuali', PiggyBank],
  ['capacity', 'Liquidità investibile', Gauge],
  ['reports', 'Report', ChartPie, 'Analisi'],
  ['trends', 'Indicatori', ChartSpline],
  ['merchants', 'Esercenti', Store],
  ['subscriptions', 'Abbonamenti', Receipt],
  ['returns', 'Panoramica rendimenti', TrendingUp, 'Rendimenti'],
  ['rates', 'Tassi e costi', Percent],
  ['locks', 'Vincoli', LockKeyhole],
  ['interest', 'Interessi', Coins],
  ['maturities', 'Scadenziario', CalendarClock],
  ['simulator', 'Simulatore', Calculator],
  ['investments', 'Panoramica ETF', ChartSpline, 'Investimenti'],
  ['portfolios', 'Portafogli', Wallet],
  ['instruments', 'Strumenti', Layers],
  ['trades', 'Operazioni', ArrowRightLeft],
  ['plans', 'Piani di accumulo', Repeat],
  ['dividends', 'Dividendi', Coins],
  ['quotes', 'Quotazioni', TrendingUp],
  ['performance', 'Performance', ChartColumn],
  ['rebalance', 'Ribilanciamento', ChartPie],
  ['wealth', 'Patrimonio netto', ChartColumn, 'Patrimonio'],
  ['assets', 'Attività e passività', Layers],
  ['categories', 'Categorie e regole', Tags, 'Preferenze'],
  ['booking', 'Contabilizzazione', Clock3],
  ['baseline', 'Situazione iniziale', Flag],
  ['periods', 'Periodi', CalendarCheck],
  ['settings', 'Dati e backup', Settings],
  ['maintenance', 'Manutenzione', ArchiveRestore],
] as const
function App() {
  const [, refreshDay] = useState(today)
  useEffect(() => {
    const update = () => refreshDay(today())
    const timer = setInterval(update, 30000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const [snapshot, sync] = useState<{ version: number; data: Data }>(),
    [example, tryDemo] = useState<Data>()
  const [page, navigate] = useState(location.hash.slice(1) || 'home'),
    [date, setDate] = useState(today()),
    [month, setMonth] = useState(today().slice(0, 7))
  const [error, warn] = useState(''),
    [add, show] = useState(false),
    [busy, wait] = useState(false)
  const [mobile, drawer] = useState(false),
    [compact, collapse] = useState(false),
    [privateMode, hide] = useState(() => sessionStorage.getItem('private') === 'true'),
    [dark, theme] = useState(localStorage.theme === 'dark')

  const dirty = useRef(false)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = bar.current
    if (!element) return
    const resize = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--bar-height', element.offsetHeight + 'px')
    })
    resize.observe(element)
    return () => resize.disconnect()
  }, [!!snapshot])
  const [blocked, block] = useState<Data>()
  function canLeave(next: string) {
    if (next === 'baseline' || !dirty.current) return true
    if (!confirm('Uscire senza salvare la situazione iniziale? Le modifiche in bozza andranno perse.'))
      return false
    dirty.current = false
    return true
  }
  useEffect(() => {
    fetch('/api')
      .then(async (r) => {
        if (!r.ok) throw Error()
        sync(await r.json())
      })
      .catch(() => warn('Archivio non raggiungibile. Ricarica la pagina.'))
    const route = () => {
      const next = location.hash.slice(1) || 'home'
      if (canLeave(next)) navigate(next)
      else history.replaceState(null, '', '#baseline')
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('hashchange', route)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('hashchange', route)
      window.removeEventListener('beforeunload', unload)
    }
  }, [])
  useEffect(() => {
    if (page !== 'moves' && page !== 'reconcile') setStatement(undefined)
    window.scrollTo(0, 0)
    drawer(false)
  }, [page])
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.classList.toggle('private', privateMode)
  const [target, focus] = useState<{ page: string; id?: string }>()
  const focusAccount = target?.page === page ? target.id : undefined
  const [statement, setStatement] = useState<Props['statement']>()
  const go: Props['go'] = (s, id, comparison) => {
    if (!canLeave(s)) return
    setStatement(comparison)
    if (comparison && s === 'moves') setMonth(comparison.date.slice(0, 7))
    focus({ page: s, id })
    drawer(false)
    navigateTo(s)
    navigate(s)
  }
  const save = async (next: Data, reopenFrom?: string, restore?: boolean) => {
    if (!snapshot || busy) return false
    wait(true)
    warn('')
    try {
      const current = example ?? snapshot.data
      if (example || lastClosed(current) || lastClosed(next)) {
        const checked = schema.safeParse(next)
        if (!checked.success) throw Error('Campo non valido: ' + checked.error.issues[0].path.join('.'))
        validate(checked.data)
        try {
          checkClosingUpdate(schema.parse(current), checked.data, reopenFrom)
        } catch (e) {
          if (e instanceof ClosedHistoryError) {
            block(checked.data)
            return false
          }
          throw e
        }
        if (example) {
          tryDemo(checked.data)
          return true
        }
      }
      const r = await fetch('/api', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: next, version: snapshot.version, reopenFrom, restore }),
      }).catch(() => {
        throw Error('Archivio non raggiungibile. Controlla la connessione e riprova.')
      })
      const json = await r.json()
      if (!r.ok) throw Error(json.message || 'Salvataggio non riuscito')
      sync(json)
      return true
    } catch (e) {
      warn((e as Error).message)
      return false
    } finally {
      wait(false)
    }
  }
  if (!snapshot) return <div className="panel">{error || 'Apertura archivio…'}</div>
  const props: Props = {
    demo: !!example,
    statement,
    pendingOnly: page === 'moves' && focusAccount === '@pending',
    focusAccount,
    data: example ?? snapshot.data,
    page,
    go,
    save,
    month,
    setMonth,
  }
  const showDemo = () => {
    tryDemo(demo(today().slice(0, 7)))
    go('home')
  }
  const title = pages.find((p) => p[0] === page)?.[1] ?? 'Dashboard'
  const togglePrivacy = () => {
    sessionStorage.setItem('private', String(!privateMode))
    hide(!privateMode)
  }
  const toggleTheme = () => {
    localStorage.theme = dark ? 'light' : 'dark'
    theme(!dark)
  }
  const closing =
    (run: () => void): Action[2] =>
    () => {
      drawer(false)
      run()
    }
  const actions: Action[] = [
    ...(page === 'baseline' ? [] : [['Nuovo movimento', Plus, closing(() => afterLayers(() => show(true)))] as const]),
    [
      privateMode ? 'Mostra importi · privacy' : 'Nascondi importi · privacy',
      privateMode ? Eye : EyeOff,
      closing(togglePrivacy),
    ],
    [dark ? 'Passa al tema chiaro' : 'Passa al tema scuro', dark ? Sun : Moon, closing(toggleTheme)],
  ]
  const navigation = <Navigation pages={pages} actions={actions} {...props} />
  const screen = (
    <div
      onClickCapture={(e) => {
        // WebKit does not focus a tapped button before opening its dialog.
        if (document.activeElement === document.body && e.target instanceof Element)
          e.target.closest('button')?.focus({ preventScroll: true })
      }}
      className={compact ? 'shell compact' : 'shell'}
    >
      {mobile && (
        <Modal sheet title="Altre sezioni" onClose={() => drawer(false)}>
          {navigation}
        </Modal>
      )}
      <aside>
        <div className="logo">
          <img src="/cashflow.svg" width="35" height="35" alt="" />
          <span>Cashflow</span>
        </div>
        {!mobile && navigation}
        <div className="local row">
          <ShieldCheck />
          <span>{example ? 'Dati dimostrativi' : 'Archivio locale'}</span>
        </div>
      </aside>
      <main>
        <header className="between">
          <div className="row">
            <button
              className="icon ghost desktop"
              aria-label={compact ? 'Espandi menu' : 'Comprimi menu'}
              onClick={() => collapse(!compact)}
            >
              <PanelLeft />
            </button>

            <h1>{title}</h1>
          </div>
          <div className="row">
            <span className="desktop cap muted">
              {labelDate(today(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
            <button
              className="icon ghost"
              aria-label="Nascondi importi"
              aria-pressed={privateMode}
              onClick={togglePrivacy}
            >
              {privateMode ? <EyeOff /> : <Eye />}
            </button>
            <button
              className="icon ghost"
              aria-label="Cambia tema"
              onClick={toggleTheme}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {page !== 'baseline' && (
              <button className="primary desktop" aria-label="Nuovo movimento" onClick={() => show(true)}>
                <Plus />
                <span className="desktop">Nuovo movimento</span>
              </button>
            )}
          </div>
        </header>
        <div className="content" key={page + !!example}>
          {example && (
            <div className="demo between">
              Demo · le modifiche sono temporanee
              <button
                onClick={() => {
                  if (!canLeave('home')) return
                  tryDemo(undefined)
                  go('home')
                  setMonth(today().slice(0, 7))
                }}
              >
                Esci dalla demo <X />
              </button>
            </div>
          )}
          {lastClosed(props.data) &&
            [
              'calendar',
              'moves',
              'recurring',
              'budget',
              'settings',
              'baseline',
              'rates',
              'locks',
              'interest',
            ].includes(page) && (
              <div className="demo between">
                <span>
                  Storico consolidato fino a{' '}
                  {labelDate(lastClosed(props.data) + '-01', { month: 'long', year: 'numeric' })}
                </span>
                <button onClick={() => go('periods')}>
                  Gestisci periodi <CalendarCheck />
                </button>
              </div>
            )}
          {page === 'booking' ? (
            <Booking {...props} />
          ) : page === 'maintenance' ? (
            <Maintenance {...props} demo={!!example} />
          ) : page === 'notifications' ? (
            <Notifications {...props} />
          ) : page === 'reconcile' ? (
            <Reconciliation {...props} />
          ) : page === 'trends' ? (
            <Trends {...props} />
          ) : ['funds', 'capacity'].includes(page) ? (
            <Reserves {...props} />
          ) : page === 'baseline' ? (
            <Baseline
              {...props}
              onDirtyChange={(value) => {
                dirty.current = value
              }}
            />
          ) : page === 'investments' ? (
            <Investments {...props} />
          ) : page === 'performance' ? (
            <Performance {...props} />
          ) : page === 'rebalance' ? (
            <Rebalance {...props} />
          ) : ['portfolios', 'instruments', 'trades', 'plans', 'dividends', 'quotes'].includes(page) ? (
            <div className="stack">
              {page === 'quotes' && <SyncQuotes demo={!!example} version={snapshot.version} sync={sync} />}
              <Operations key={page} {...props} section={page} />
            </div>
          ) : page === 'periods' ? (
            <Periods {...props} />
          ) : ['returns', 'interest', 'maturities'].includes(page) ? (
            <Returns {...props} />
          ) : ['rates', 'locks'].includes(page) ? (
            <Terms {...props} />
          ) : page === 'simulator' ? (
            <Simulator {...props} />
          ) : ['calendar', 'forecast'].includes(page) ? (
            <Calendar {...props} date={date} setDate={setDate} />
          ) : ['accounts', 'cards', 'moves', 'recurring', 'categories'].includes(page) ? (
            <Finance key={focusAccount} {...props} />
          ) : ['budget', 'goals', 'reports', 'merchants', 'subscriptions', 'wealth', 'assets'].includes(
              page,
            ) ? (
            <Insights {...props} />
          ) : page === 'settings' ? (
            <Tools {...props} showDemo={showDemo} />
          ) : (
            <Dashboard
              {...props}
              showDemo={showDemo}
              openDay={(d) => {
                setDate(d)
                setMonth(d.slice(0, 7))
                go('calendar')
              }}
            />
          )}
        </div>
      </main>
      <div ref={bar} role="group" aria-label="Accesso rapido" className="quick-bar">
        <button aria-current={page === 'home' ? 'page' : undefined} onClick={() => go('home')}>
          <LayoutDashboard />
          <span>Dashboard</span>
        </button>
        <button aria-current={page === 'calendar' ? 'page' : undefined} onClick={() => go('calendar')}>
          <CalendarDays />
          <span>Calendario</span>
        </button>
        <button
          className="primary"
          aria-label="Nuovo movimento"
          disabled={page === 'baseline'}
          onClick={() => show(true)}
        >
          <Plus />
          <span>Movimento</span>
        </button>
        <button aria-current={page === 'moves' ? 'page' : undefined} onClick={() => go('moves')}>
          <ArrowRightLeft />
          <span>Movimenti</span>
        </button>
        <button aria-expanded={mobile} onClick={() => drawer(!mobile)}>
          <Menu />
          <span>Altro</span>
        </button>
      </div>
      {add && (
        <MoveForm
          {...props}
          date={page === 'calendar' && date.startsWith(month) ? date : today()}
          onClose={() => show(false)}
        />
      )}
      {blocked && <BlockedChange before={props.data} after={blocked} close={() => block(undefined)} />}
      {error && (
        <button role="alert" className="error" onClick={() => warn('')}>
          {error}
          <X />
        </button>
      )}
    </div>
  )
  return (
    <ScreenContext.Provider value={{ error, privateMode }}>
      <ListOrderProvider data={props.data} demo={!!example}>
        {screen}
      </ListOrderProvider>
    </ScreenContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
