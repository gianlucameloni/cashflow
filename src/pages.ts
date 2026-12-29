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
  Download,
  FileUp,
  Flag,
  Gauge,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutGrid,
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

// Sections follow what a person does: everyday entries, then accounts and assets, then setup.
// A section with the same name as its group stands alone in the menu, without a heading.
export const groups: { name: string; sections: Section[] }[] = [
  {
    name: 'Ogni giorno',
    sections: [
      only(page('home', 'Dashboard', LayoutDashboard)),
      section(
        'Movimenti',
        ArrowRightLeft,
        page('moves', 'Movimenti', ArrowRightLeft),
        page('recurring', 'Ricorrenze', Repeat),
        page('subscriptions', 'Abbonamenti', Receipt),
        page('import', 'Importa estratto conto', FileUp, 'Importa'),
      ),
      section(
        'Calendario',
        CalendarDays,
        page('calendar', 'Calendario', CalendarDays),
        page('forecast', 'Previsioni', ChartSpline),
      ),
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
    name: 'Conti e patrimonio',
    sections: [
      section(
        'Conti e carte',
        Landmark,
        page('accounts', 'Conti', Landmark),
        page('cards', 'Carte di credito', CreditCard),
        page('rates', 'Tassi e costi', Percent),
        page('locks', 'Vincoli', LockKeyhole),
        page('reconcile', 'Riconciliazione', Scale),
      ),
      section(
        'Rendimenti',
        TrendingUp,
        page('returns', 'Panoramica rendimenti', TrendingUp, 'Panoramica'),
        page('interest', 'Interessi', Coins),
        page('maturities', 'Scadenziario', CalendarClock),
        page('simulator', 'Simulatore', Calculator),
      ),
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
    name: 'Impostazioni',
    sections: [
      section(
        'Impostazioni',
        Settings,
        page('booking', 'Nuovi movimenti', Clock3),
        page('display', 'Visualizzazione', LayoutGrid),
        page('categories', 'Categorie e regole', Tags),
        page('baseline', 'Situazione iniziale', Flag),
        page('periods', 'Periodi', CalendarCheck),
        page('settings', 'Backup ed esportazione', Download, 'Backup'),
        page('maintenance', 'Manutenzione', ArchiveRestore),
      ),
    ],
  },
]
// The bell in the header opens this page from anywhere, so the menu leaves it out.
const notifications = only(page('notifications', 'Centro notifiche', Bell))
// What a person may type when the page title does not come to mind. The search
// shows the matching phrase, so write each one as a readable task or topic.
const tasks: Record<string, string[]> = {
  home: ['Riepilogo del mese'],
  calendar: ['Saldi giornalieri', 'Addebiti e scadenze in arrivo'],
  forecast: ['Simula una spesa', 'Liquidità futura'],
  notifications: ['Avvisi e promemoria', 'Telegram, ntfy e webhook'],
  accounts: ['Nuovo conto', 'Aggiungi conto corrente, deposito o broker', 'Rettifica saldo', 'Conto predefinito'],
  cards: ['Nuova carta', 'Estratto conto della carta', 'Bollo sull’estratto conto', 'Carta predefinita'],
  rates: ['Remunerazione e interessi del conto', 'Imposta di bollo e tasse', 'Commissioni e canone', 'Condizioni del conto'],
  moves: ['Spese, entrate e rimborsi', 'Giroconti e bonifici', 'Operazioni in attesa', 'Etichette e tag'],
  recurring: ['Rate, stipendio e affitto', 'Spese fisse e bollette'],
  subscriptions: ['Prossimi rinnovi'],
  reconcile: ['Verifica saldo con la banca', 'Quadratura del conto'],
  budget: ['Limiti di spesa', 'Quanto posso spendere'],
  goals: ['Obiettivo di risparmio'],
  funds: ['Accantonamenti e risparmio'],
  capacity: ['Quanto posso investire'],
  reports: ['Spese per categoria', 'Grafici di entrate e uscite'],
  trends: ['Tasso di risparmio', 'Inflazione e potere d’acquisto', 'Spesa media mensile'],
  merchants: ['Negozi e spese per esercente'],
  returns: ['Interessi netti da incassare'],
  interest: ['Liquidazioni degli interessi'],
  maturities: ['Scadenze dei vincoli e svincoli'],
  simulator: ['Quanto posso vincolare'],
  locks: ['Conto deposito vincolato', 'Svincolo anticipato', 'Nuovo vincolo'],
  investments: ['Posizioni e valore dei titoli'],
  trades: ['Acquisto e vendita di ETF', 'Importa operazioni CSV del broker'],
  portfolios: ['Bollo sui titoli', 'Broker e conto di regolamento'],
  instruments: ['ISIN e ticker', 'Aliquota e tasse sulle plusvalenze'],
  plans: ['PAC'],
  dividends: ['Cedole e proventi'],
  quotes: ['Prezzi degli ETF', 'Aggiorna quotazioni'],
  performance: ['Andamento e rendimento del portafoglio'],
  rebalance: ['Simula un versamento', 'Ripartizione desiderata'],
  wealth: ['Evoluzione patrimoniale', 'Imposte sulla vendita dei titoli'],
  assets: ['Casa, auto e altri beni', 'Mutuo, prestiti e debiti'],
  categories: ['Sottocategorie', 'Regole automatiche'],
  booking: [
    'Conti predefiniti',
    'Configurazione e preferenze',
    'Contabilizzazione e tempi di attesa',
    'Data contabile e valuta',
  ],
  display: ['Vista a schede o tabella', 'Preferenze degli elenchi'],
  baseline: ['Saldi iniziali'],
  periods: ['Chiusura mensile', 'Chiudi o riapri un mese', 'Consolida lo storico'],
  import: ['CSV della banca'],
  settings: ['Esporta movimenti CSV', 'Ripristina backup JSON', 'Esplora la demo'],
  maintenance: ['Annulla o ripristina una modifica', 'Cestino', 'Backup automatici', 'Versione e aggiornamenti'],
}
const sections = [...groups.flatMap((g) => g.sections), notifications]
export const pages = sections.flatMap((s) => s.pages)
export const sectionOf = (id: string) => sections.find((s) => s.pages.some((p) => p.id === id))

const words = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .match(/[\p{L}\p{N}]+/gu) ?? []
// Ignore the final vowel of longer words: tasso finds Tassi, spesa finds Spese.
const stem = (word: string) => (word.length > 4 ? word.replace(/[aeiou]$/, '') : word)
const small = new Set('a al con da del della dei di e i il la le lo per un una'.split(' '))
function mentions(text: string, query: string) {
  if (text.toLowerCase().includes(query)) return true
  const typed = words(query).filter((w) => !small.has(w))
  const present = words(text)
  return typed.length > 0 && typed.every((t) => present.some((w) => w.startsWith(stem(t))))
}
// Titles come first, then section names, then loose matches and tasks.
// The last two follow the commands, so that typing nuovo still records a movement.
export type Found = { page: Page; hint: string; loose: boolean }
export function findPages(text: string): Found[] {
  const query = text.toLowerCase().trim()
  if (!query) return []
  const found = sections.flatMap((s) =>
    s.pages.map((page) => {
      const context = s.label === page.title ? '' : s.label
      const task = tasks[page.id].find((t) => mentions(t, query))
      const names = [page.title, s.label]
      const literal = names.findIndex((n) => n.toLowerCase().includes(query))
      const similar = names.findIndex((n) => mentions(n, query))
      const rank = literal >= 0 ? literal : similar >= 0 ? 2 + similar : task ? 4 : 5
      return { page, rank, loose: rank > 1, hint: [context, rank === 4 && task].filter(Boolean).join(' · ') }
    }),
  )
  return found.filter((f) => f.rank < 5).sort((a, b) => a.rank - b.rank)
}
