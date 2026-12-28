import {
  ArchiveRestore,
  ArrowRightLeft,
  Bell,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ChartPie,
  ChartSpline,
  Clock3,
  Coins,
  CreditCard,
  Flag,
  Gauge,
  Landmark,
  Layers,
  LayoutDashboard,
  LockKeyhole,
  Percent,
  PiggyBank,
  Receipt,
  Repeat,
  Scale,
  Settings,
  Store,
  Tags,
  Target,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

// Each page keeps its own hash, so bookmarks and favorites survive a reorganization.
// The tab label can be shorter than the title because the section gives it context.
export type Page = { id: string; title: string; icon: LucideIcon; tab: string }
export type Section = { label: string; icon: LucideIcon; pages: Page[] }
const page = (id: string, title: string, icon: LucideIcon, tab = title): Page => ({ id, title, icon, tab })
const only = (p: Page, label = p.title): Section => ({ label, icon: p.icon, pages: [p] })
const section = (label: string, icon: LucideIcon, ...pages: Page[]): Section => ({ label, icon, pages })

export const groups: { name: string; sections: Section[] }[] = [
  {
    name: 'Panoramica',
    sections: [
      only(page('home', 'Dashboard', LayoutDashboard)),
      section(
        'Calendario e previsioni',
        CalendarDays,
        page('calendar', 'Calendario', CalendarDays),
        page('forecast', 'Previsioni', ChartSpline),
      ),
      only(page('notifications', 'Centro notifiche', Bell)),
    ],
  },
  {
    name: 'Finanze',
    sections: [
      section(
        'Conti e carte',
        Landmark,
        page('accounts', 'Conti', Landmark),
        page('cards', 'Carte di credito', CreditCard),
      ),
      only(page('rates', 'Tassi e costi', Percent)),
      only(page('moves', 'Movimenti', ArrowRightLeft)),
      section(
        'Ricorrenze',
        Repeat,
        page('recurring', 'Ricorrenze', Repeat),
        page('subscriptions', 'Abbonamenti', Receipt),
      ),
      only(page('reconcile', 'Riconciliazione', Scale)),
      section(
        'Budget e obiettivi',
        Wallet,
        page('budget', 'Budget', Wallet),
        page('goals', 'Obiettivi', Target),
        page('funds', 'Fondi virtuali', PiggyBank),
        page('capacity', 'Liquidità investibile', Gauge),
      ),
    ],
  },
  {
    name: 'Analisi',
    sections: [
      section(
        'Report e indicatori',
        ChartPie,
        page('reports', 'Report', ChartPie),
        page('trends', 'Indicatori', ChartSpline),
        page('merchants', 'Esercenti', Store),
      ),
    ],
  },
  {
    name: 'Crescita',
    sections: [
      section(
        'Rendimenti',
        TrendingUp,
        page('returns', 'Panoramica rendimenti', TrendingUp, 'Panoramica'),
        page('interest', 'Interessi', Coins),
        page('maturities', 'Scadenziario', CalendarClock),
        page('simulator', 'Simulatore', Calculator),
      ),
      only(page('locks', 'Vincoli', LockKeyhole)),
      section(
        'Investimenti',
        ChartSpline,
        page('investments', 'Panoramica ETF', ChartSpline, 'Panoramica'),
        page('trades', 'Operazioni', ArrowRightLeft),
        page('portfolios', 'Portafogli', Wallet),
        page('instruments', 'Strumenti', Layers),
        page('plans', 'Piani di accumulo', Repeat),
        page('dividends', 'Dividendi', Coins),
        page('quotes', 'Quotazioni', TrendingUp),
        page('performance', 'Performance', ChartColumn),
        page('rebalance', 'Ribilanciamento', ChartPie),
      ),
      section(
        'Patrimonio',
        ChartColumn,
        page('wealth', 'Patrimonio netto', ChartColumn),
        page('assets', 'Attività e passività', Layers),
      ),
    ],
  },
  {
    name: 'Impostazioni',
    sections: [
      section(
        'Configurazione',
        Settings,
        page('categories', 'Categorie e regole', Tags),
        page('booking', 'Contabilizzazione', Clock3),
        page('baseline', 'Situazione iniziale', Flag),
        page('periods', 'Periodi', CalendarCheck),
      ),
      section(
        'Dati e manutenzione',
        ArchiveRestore,
        page('settings', 'Dati e backup', Settings),
        page('maintenance', 'Manutenzione', ArchiveRestore),
      ),
    ],
  },
]
export const pages = groups.flatMap((g) => g.sections.flatMap((s) => s.pages))
export const sectionOf = (id: string) =>
  groups.flatMap((g) => g.sections).find((s) => s.pages.some((p) => p.id === id))
