import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { DraftActions, Modal } from './ui'
import { today } from './model'
import { criteria, listOrder, type Group, type Named, type Preferences, type Preference } from './listOrder'
import type { Data } from './types'

const Context = createContext<{
  prefs: Preferences
  order: ReturnType<typeof listOrder>
  change: (group: Group, pref: Preference) => void
}>({ prefs: {}, order: (_, items) => items, change: () => {} })

function read(key: string): Preferences {
  const prefs: Preferences = {}
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    for (const group of Object.keys(criteria) as Group[]) {
      const pref = saved?.[group]
      if (pref && ['archive', 'az', 'za', 'manual', ...Object.keys(criteria[group])].includes(pref.by))
        prefs[group] = {
          by: pref.by,
          manual: Array.isArray(pref.manual) ? pref.manual.filter((v: unknown) => typeof v === 'string') : [],
        }
    }
  } catch {}
  return prefs
}

export function ListOrderProvider({
  data,
  demo,
  children,
}: {
  data: Data
  demo?: boolean
  children: ReactNode
}) {
  const key = demo ? 'demo-list-order' : 'list-order'
  const [saved, set] = useState(() => ({
    'demo-list-order': read('demo-list-order'),
    'list-order': read('list-order'),
  }))
  const prefs = saved[key]
  const now = today()
  const order = useMemo(() => listOrder(data, prefs, now), [data, prefs, now])
  function change(group: Group, pref: Preference) {
    const next = { ...prefs, [group]: pref }
    set({ ...saved, [key]: next })
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {}
  }
  return <Context.Provider value={{ prefs, order, change }}>{children}</Context.Provider>
}
export function DraftListOrder({ data, children }: { data: Data; children: ReactNode }) {
  const parent = useContext(Context)
  const now = today()
  const order = useMemo(() => listOrder(data, parent.prefs, now), [data, parent.prefs, now])
  return <Context.Provider value={{ ...parent, order }}>{children}</Context.Provider>
}
export function useListOrder() {
  return useContext(Context).order
}

export function OrderControl({ group, items }: { group: Group; items: Named[] }) {
  const { prefs, order, change } = useContext(Context)
  const [draft, setDraft] = useState<Named[]>()
  const by = prefs[group]?.by ?? 'archive'
  if (items.length < 2) return null
  const start = () => {
    const saved = prefs[group]?.manual
    if (!saved?.length) return setDraft(order(group, items))
    const indices = new Map(saved.map((id, index) => [id, index]))
    setDraft(
      [...items].sort((a, b) => (indices.get(a.id) ?? saved.length) - (indices.get(b.id) ?? saved.length)),
    )
  }
  function move(i: number, step: number) {
    if (!draft) return
    const next = [...draft]
    next.splice(i + step, 0, ...next.splice(i, 1))
    setDraft(next)
  }
  return (
    <>
      <label className="list-order">
        Ordina per
        <select
          value={by}
          onChange={(e) => {
            const choice = e.target.value
            if (choice === 'manual') start()
            else change(group, { ...prefs[group], by: choice })
          }}
        >
          <option value="archive">{group === 'locks' ? 'Predefinito' : 'Ordine archivio'}</option>
          <option value="az">Nome A–Z</option>
          <option value="za">Nome Z–A</option>
          {Object.entries(criteria[group]).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
              {['balance', 'free', 'value', 'used', 'rate'].includes(value) ? ' ↓' : ''}
            </option>
          ))}
          <option value="manual">Manuale</option>
        </select>
      </label>
      {by === 'manual' && (
        <button type="button" onClick={start}>
          Riordina
        </button>
      )}
      {draft && (
        <Modal title="Ordine manuale" onClose={() => setDraft(undefined)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              change(group, { by: 'manual', manual: draft.map((x) => x.id) })
              setDraft(undefined)
            }}
          >
            <input type="hidden" value={JSON.stringify(draft.map((x) => x.id))} />
            <p>Sposta gli elementi con le frecce. L’ordine viene salvato in questo browser.</p>
            <div aria-live="polite">
              {draft.map((item, i) => (
                <div className="between list-order-item" key={item.id}>
                  <span>
                    {i + 1}. {item.name}
                  </span>
                  <div className="row">
                    <button
                      type="button"
                      className="icon"
                      disabled={!i}
                      aria-label={'Sposta su ' + item.name}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      type="button"
                      className="icon"
                      disabled={i === draft.length - 1}
                      aria-label={'Sposta giù ' + item.name}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <DraftActions>
              <button type="button" onClick={() => setDraft(undefined)}>
                Annulla
              </button>
              <button type="submit" className="primary">
                Salva ordine
              </button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </>
  )
}
