import { useListOrder } from './ListOrderControl'
import { accountSubtitle } from './accountOptions'
import { useEffect, useState, type KeyboardEvent as KeyPress } from 'react'
import { ChevronDown, LockKeyhole, Search, Star, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import type { Data, Props } from './types'
import { Modal } from './ui'
import { allMoves, money } from './ledger'
import './navigation.css'

function useList(key: string) {
  const [list, set] = useState<string[]>(() => {
    try {
      const values = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (Array.isArray(values)) return values.filter((x) => typeof x === 'string')
    } catch {}
    return []
  })
  const toggle = (id: string) => {
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    set(next)
    localStorage.setItem(key, JSON.stringify(next))
  }
  return [list, toggle] as const
}
type Page = readonly [string, string, LucideIcon, string?]
export type Action = readonly [name: string, icon: LucideIcon, run: () => void]
type Result = {
  name: string
  page: string
  detail: string
  month?: string
  focus?: string
  amount?: number
  source?: string
}
function matches(data: Data, q: string, order: ReturnType<typeof useListOrder>): Result[] {
  const results: Result[] = []
  const add = (name: string, page: string, detail: string, focus?: string, rest?: Partial<Result>) => {
    if (results.length < 40 && (name + ' ' + detail).toLowerCase().includes(q))
      results.push({ name, page, detail, focus, ...rest })
  }
  const names = new Map([...data.accounts, ...data.cards].map((a) => [a.id, a.name]))
  for (const a of order('accounts', data.accounts)) add(a.name, 'accounts', accountSubtitle(a), a.id)
  for (const c of order('cards', data.cards)) add(c.name, 'cards', 'Carta', c.id)
  for (const i of order('instruments', data.invest?.instruments ?? []))
    add(i.name, 'instruments', i.ticker + ' · ' + i.isin)
  for (const f of data.funds ?? []) add(f.name, 'funds', 'Fondo virtuale')
  for (const g of data.goals) add(g.name, 'goals', 'Obiettivo')
  for (const l of order('locks', data.locks ?? [])) add(l.name, 'locks', 'Vincolo', l.account)
  for (const a of data.assets) add(a.name, 'assets', a.kind)
  for (const m of [...allMoves(data)].sort((a, b) => b.start.localeCompare(a.start))) {
    const detail = [m.start.split('-').reverse().join('/'), m.category, m.merchant, m.tags?.join(' ')]
      .filter(Boolean)
      .join(' · ')
    add(m.name, m.frequency ? 'recurring' : 'moves', detail, m.name, {
      month: m.start.slice(0, 7),
      amount: m.to ? Math.abs(m.value) : m.value,
      source: [names.get(m.account), m.to && names.get(m.to)].filter(Boolean).join(' → '),
    })
    if (results.length >= 40) break
  }
  return results
}
// Arrows move between the field and the results. Enter in the field opens the first one.
function moveFocus(e: KeyPress<HTMLDivElement>) {
  if (e.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('input, .cf-hits button')]
  const index = items.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Enter') {
    if (index !== 0) return
    // A dialog opened by the click would receive the rest of this key press.
    e.preventDefault()
    items[1]?.click()
    return
  }
  e.preventDefault()
  const next = items[(index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]
  next.focus()
  next.scrollIntoView({ block: 'nearest' })
}
export function Navigation({
  pages,
  page,
  data,
  go,
  setMonth,
  actions,
}: Props & { pages: readonly Page[]; actions: readonly Action[] }) {
  const [favorites, star] = useList('nav-stars')
  const [folded, toggle] = useList('nav-folded')
  const [query, search] = useState<string>()
  const groups = new Map<string, Page[]>()
  let group = ''
  for (const p of pages) {
    if (p[3]) {
      group = p[3]
      groups.set(group, [])
    }
    groups.get(group)!.push(p)
  }
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('[role=dialog]')
      ) {
        e.preventDefault()
        search('')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const q = query?.toLowerCase().trim() ?? ''
  const order = useListOrder()
  const results = q ? matches(data, q, order) : []
  const filtered = pages.filter((p) => p[1].toLowerCase().includes(q))
  const commands = q ? actions.filter(([name]) => name.toLowerCase().includes(q)) : []
  const destination = ([id, text, Icon]: Page, fav = false) => (
    <button
      key={id}
      title={text}
      data-page={fav ? undefined : id}
      aria-current={page === id ? 'page' : undefined}
      onClick={() => go(id)}
    >
      <Icon />
      <span>{id === 'returns' && !fav ? 'Panoramica' : text}</span>
    </button>
  )
  return (
    <>
      <nav aria-label="Sezioni">
        <button className="cf-search" title="Cerca" aria-label="Cerca in Cashflow" onClick={() => search('')}>
          <Search />
          <span>Cerca</span>
          <kbd>{navigator.platform.startsWith('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
        </button>
        <button
          className="cf-star"
          aria-pressed={favorites.includes(page)}
          title="Pagina preferita"
          onClick={() => star(page)}
        >
          <Star fill={favorites.includes(page) ? 'currentColor' : 'none'} />
          <span>{favorites.includes(page) ? 'Rimuovi preferito' : 'Aggiungi preferito'}</span>
        </button>
        {!!data.locks?.length && !favorites.includes('locks') && (
          <button className="mobile" onClick={() => go('locks')}>
            <LockKeyhole />I miei vincoli
          </button>
        )}
        {!!favorites.length && (
          <div className="cf-pinned">
            <small>Preferiti</small>
            {pages.filter((p) => favorites.includes(p[0])).map((p) => destination(p, true))}
          </div>
        )}
        {[...groups].map(([name, list]) => (
          <div key={name}>
            <button className="cf-group" aria-expanded={!folded.includes(name)} onClick={() => toggle(name)}>
              {name}
              <ChevronDown size={14} />
            </button>
            <div className={folded.includes(name) ? 'cf-folded' : ''}>{list.map((p) => destination(p))}</div>
          </div>
        ))}
      </nav>
      {query !== undefined && (
        <Modal title="Cerca in Cashflow" onClose={() => search(undefined)}>
          <div className="stack" onKeyDown={moveFocus}>
            <input
              autoFocus
              type="search"
              aria-label="Cerca pagine e dati"
              placeholder="Pagine, conti, movimenti, ETF…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="cf-hits">
              {filtered.map(([id, text, Icon]) => (
                <button
                  key={id}
                  onClick={() => {
                    search(undefined)
                    go(id)
                  }}
                >
                  <Icon />
                  {text}
                </button>
              ))}
              {commands.map(([name, Icon, run]) => (
                <button
                  key={name}
                  onClick={() => {
                    search(undefined)
                    run()
                  }}
                >
                  <Icon />
                  {name}
                </button>
              ))}
              {results.map((r, index) => (
                <button
                  key={index}
                  onClick={() => {
                    search(undefined)
                    if (r.month) setMonth(r.month)
                    go(r.page, r.focus)
                  }}
                >
                  <span>
                    {r.name}
                    <small>{[r.source, r.detail].filter(Boolean).join(' · ')}</small>
                  </span>
                  {r.amount !== undefined && <b className="amount">{money(r.amount)}</b>}
                </button>
              ))}
              {!filtered.length && !commands.length && !results.length && <p>Nessun risultato.</p>}
              {results.length === 40 && <small>Primi 40 risultati. Affina la ricerca.</small>}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
const widgets = {
  numbers: 'Riepilogo mensile',
  growth: 'Risparmio e titoli',
  cash: 'Liquidità e vincoli',
  trend: 'Andamento del saldo',
  accounts: 'Conti e carte',
  upcoming: 'Prossime scadenze',
  spending: 'Spese per categoria',
}
export function useWidgets() {
  const [hidden, toggle] = useList('dashboard-hidden')
  const [open, show] = useState(false)
  const visible = (id: keyof typeof widgets) => !hidden.includes(id)
  const controls = (
    <div className="cf-widget-controls">
      <button className="ghost" onClick={() => show(true)}>
        <SlidersHorizontal />
        Personalizza
      </button>
      {open && (
        <Modal title="Personalizza dashboard" onClose={() => show(false)}>
          <div className="stack">
            <p>
              Scegli le sezioni da mostrare su questo dispositivo. Le sezioni senza dati possono restare
              nascoste.
            </p>
            {Object.entries(widgets).map(([id, name]) => (
              <label className="cf-widget-toggle" key={id}>
                <input type="checkbox" checked={!hidden.includes(id)} onChange={() => toggle(id)} />
                {name}
              </label>
            ))}
            <button className="primary" onClick={() => show(false)}>
              Fine
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
  return { visible, controls }
}
