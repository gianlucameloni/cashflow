import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Pin, PinOff, Plus, SlidersHorizontal, X } from 'lucide-react'
import { DraftActions, Modal } from './ui'
import { today } from './model'
import {
  basic,
  categories,
  categoryOrder,
  categorical,
  dated,
  descending,
  numeric,
  readPreferences,
  rulesOf,
  type Rule,
  criteria,
  listOrder,
  type Group,
  type Named,
  type Preferences,
  type Preference,
} from './listOrder'
import type { Data } from './types'

const Context = createContext<{
  data?: Data
  prefs: Preferences
  order: ReturnType<typeof listOrder>
  change: (group: Group, pref: Preference) => void
}>({ prefs: {}, order: (_, items) => items, change: () => {} })

function read(key: string): Preferences {
  try {
    return readPreferences(localStorage.getItem(key) ?? '{}')
  } catch {
    return {}
  }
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
  return <Context.Provider value={{ data, prefs, order, change }}>{children}</Context.Provider>
}
export function DraftListOrder({ data, children }: { data: Data; children: ReactNode }) {
  const parent = useContext(Context)
  const now = today()
  const order = useMemo(() => listOrder(data, parent.prefs, now), [data, parent.prefs, now])
  return <Context.Provider value={{ ...parent, data, order }}>{children}</Context.Provider>
}
export function useListOrder() {
  return useContext(Context).order
}

export function useAccountGrouping() {
  const { accounts } = useContext(Context).prefs
  return accounts?.by === 'kind' && accounts.grouped ? new Set(accounts.pins) : undefined
}

function directions(by: string) {
  if (numeric(by)) return ['Crescente', 'Decrescente']
  if (dated(by)) return ['Data crescente', 'Data decrescente']
  return ['A–Z', 'Z–A']
}
function choices(group: Group) {
  return {
    archive: group === 'locks' ? 'Predefinito' : 'Ordine archivio',
    name: 'Nome',
    ...criteria[group],
    manual: 'Manuale',
  }
}
function primary(pref: Preference, by: string): Preference {
  return {
    by,
    pins: pref.pins,
    manual: pref.manual,
    then: basic(by) ? [] : pref.then?.filter((r) => r.by !== by),
  }
}

function Arrows({ items, index, move }: { items: Named[]; index: number; move: (ids: string[]) => void }) {
  function swap(step: number) {
    const ids = items.map((x) => x.id)
    ids.splice(index + step, 0, ...ids.splice(index, 1))
    move(ids)
  }
  return (
    <div className="order-buttons">
      <button
        type="button"
        className="icon"
        disabled={!index}
        aria-label={'Sposta su ' + items[index].name}
        onClick={() => swap(-1)}
      >
        <ArrowUp />
      </button>
      <button
        type="button"
        className="icon"
        disabled={index === items.length - 1}
        aria-label={'Sposta giù ' + items[index].name}
        onClick={() => swap(1)}
      >
        <ArrowDown />
      </button>
    </div>
  )
}

function RuleEditor({
  rule,
  index,
  fields,
  options,
  update,
  remove,
}: {
  rule: Rule
  index: number
  fields: [string, string][]
  options: () => Named[]
  update: (rule: Rule) => void
  remove: () => void
}) {
  const { by } = rule
  const labels = directions(by)
  const custom = rule.custom && options()
  function setDirection(mode: string) {
    if (mode === 'custom') {
      const ids = options().map((x) => x.id)
      update({ by, custom: descending(rule) ? ids.reverse() : ids })
    } else update({ by, desc: mode === 'desc' })
  }
  return (
    <div className="order-rule">
      <div className="order-fields">
        <label>
          {index === 0 ? 'Ordina per' : 'Poi per'}
          <select
            aria-label={'Criterio ' + (index + 1)}
            value={by}
            onChange={(e) => update({ by: e.target.value })}
          >
            {fields.map(([v, name]) => (
              <option key={v} value={v}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {!basic(by) && (
          <label>
            Ordine
            <select
              aria-label={'Direzione ' + (index + 1)}
              value={custom ? 'custom' : descending(rule) ? 'desc' : 'asc'}
              onChange={(e) => setDirection(e.target.value)}
            >
              <option value="asc">{labels[0]}</option>
              <option value="desc">{labels[1]}</option>
              {categorical(by) && <option value="custom">Personalizzato</option>}
            </select>
          </label>
        )}
        {index > 0 && (
          <button
            type="button"
            className="icon"
            aria-label={'Rimuovi criterio ' + (index + 1)}
            onClick={remove}
          >
            <X />
          </button>
        )}
      </div>
      {custom && (
        <div className="order-priority">
          {custom.length === 0 && <p>Nessun valore da riordinare.</p>}
          {custom.map((x, j) => (
            <div className="between list-order-item" key={x.id}>
              <span>
                {j + 1}. {x.name}
              </span>
              <Arrows items={custom} index={j} move={(ids) => update({ by, custom: ids })} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function OrderEditor({
  group,
  data,
  items,
  initial,
  close,
  save,
}: {
  group: Group
  data: Data
  items: Named[]
  initial: Preference
  close: () => void
  save: (pref: Preference) => void
}) {
  const [draft, setDraft] = useState(initial)
  const now = today()
  const rules = rulesOf(draft)
  const fields = Object.entries(choices(group))
  const available = fields.filter(([by]) => !basic(by) && !rules.some((r) => r.by === by))
  const preview = useMemo(
    () => listOrder(data, { [group]: draft }, now)(group, items),
    [data, draft, group, items, now],
  )
  const pinned = preview.filter((x) => draft.pins?.includes(x.id))
  const rest = preview.slice(pinned.length)
  function setRule(index: number, rule: Rule) {
    if (!index) {
      setDraft({
        ...primary(draft, rule.by),
        ...rule,
        grouped: rule.by === 'kind' && draft.grouped,
        manual: rule.by === 'manual' && !draft.manual?.length ? preview.map((x) => x.id) : draft.manual,
      })
    } else {
      const then = [...(draft.then ?? [])]
      then[index - 1] = rule
      setDraft({ ...draft, then })
    }
  }
  function togglePin(id: string) {
    const pins = draft.pins ?? []
    setDraft({ ...draft, pins: pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id] })
  }
  return (
    <Modal title={draft.by === 'manual' ? 'Ordine manuale' : 'Personalizza ordine'} onClose={close}>
      <form
        className="stack order-editor"
        onSubmit={(e) => {
          e.preventDefault()
          save(draft)
        }}
      >
        <input type="hidden" value={JSON.stringify(draft)} />
        <p>
          {group === 'positions'
            ? 'L’ordine vale per schede e tabella in questo browser.'
            : 'L’ordine vale anche nella Dashboard e nei selettori di questo browser.'}
        </p>
        {rules.map((rule, i) => (
          <RuleEditor
            key={i}
            index={i}
            rule={rule}
            fields={fields.filter(
              ([v]) => v === rule.by || (!i && basic(v)) || available.some(([a]) => v === a),
            )}
            options={() => categoryOrder(categories(data, group, rule.by, now).items, rule.custom)}
            update={(r) => setRule(i, r)}
            remove={() => setDraft({ ...draft, then: draft.then?.filter((_, j) => j !== i - 1) })}
          />
        ))}
        {!basic(draft.by) && rules.length < 3 && available.length > 0 && (
          <button
            className="order-add"
            type="button"
            onClick={() => setRule(rules.length, { by: available[0][0] })}
          >
            <Plus /> Aggiungi criterio
          </button>
        )}
        {group === 'accounts' && draft.by === 'kind' && (
          <label className="fin-check">
            <input
              type="checkbox"
              checked={!!draft.grouped}
              onChange={(e) => setDraft({ ...draft, grouped: e.target.checked })}
            />
            Raggruppa per tipologia
          </label>
        )}
        {rules.some((r) => r.by === 'cash') && (
          <p>
            I portafogli che condividono un conto broker usano lo stesso saldo per l’ordinamento. Quelli
            collegati a un conto corrente vanno in fondo.
          </p>
        )}
        {rules.some((r) => r.by === 'remaining') && (
          <p>Il capitale nominale di oggi esclude gli interessi e gli svincoli già effettivi.</p>
        )}
        <div>
          <h3>Anteprima</h3>
          <p>
            {draft.by === 'manual' ? 'Usa le frecce per riordinare. ' : ''}Usa la puntina per tenere un
            elemento in alto.
          </p>
          {draft.grouped && !!pinned.length && (
            <p>I conti fissati hanno un subtotale separato in «In evidenza».</p>
          )}
          <div aria-live="polite">
            {preview.map((item, i) => {
              const fixed = i < pinned.length
              const title = (fixed ? 'Sblocca ' : 'Fissa in alto ') + item.name
              return (
                <div className="between list-order-item" key={item.id}>
                  <span>
                    {i + 1}. {item.name}
                    {item.archived ? ' · In archivio' : ''}
                  </span>
                  <div className="order-buttons">
                    {((fixed && pinned.length > 1) || (!fixed && draft.by === 'manual')) && (
                      <Arrows
                        items={fixed ? pinned : rest}
                        index={fixed ? i : i - pinned.length}
                        move={(ids) =>
                          setDraft(
                            fixed
                              ? { ...draft, pins: ids }
                              : { ...draft, manual: [...pinned.map((x) => x.id), ...ids] },
                          )
                        }
                      />
                    )}
                    <button
                      type="button"
                      className="icon"
                      aria-label={title}
                      title={title}
                      aria-pressed={fixed}
                      onClick={() => togglePin(item.id)}
                    >
                      {fixed ? <PinOff /> : <Pin />}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <button type="button" className="ghost order-add" onClick={() => setDraft({ by: 'archive' })}>
          Ripristina predefinito
        </button>
        <DraftActions>
          <button type="button" onClick={close}>
            Annulla
          </button>
          <button type="submit" className="primary">
            Salva ordine
          </button>
        </DraftActions>
      </form>
    </Modal>
  )
}

function reversed(data: Data, group: Group, pref: Preference): Preference {
  if (!pref.custom) return { ...pref, desc: !descending(pref) }
  const { items } = categories(data, group, pref.by, today())
  const custom = categoryOrder(items, pref.custom).map((x) => x.id)
  return { ...pref, custom: custom.reverse() }
}

// Table headings drive the same saved order as the menu, including secondary rules and pins.
export function useSorting(group?: Group) {
  const { prefs, change, data } = useContext(Context)
  const pref: Preference = (group && prefs[group]) ?? { by: 'archive' }
  const pins = pref.pins ?? []
  return {
    pins,
    sorted: (by: string) =>
      pref.by !== by
        ? undefined
        : pref.custom
          ? ('other' as const)
          : descending(pref)
            ? ('descending' as const)
            : ('ascending' as const),
    sort(by: string) {
      if (data && group) change(group, pref.by === by ? reversed(data, group, pref) : primary(pref, by))
    },
    togglePin(id: string) {
      if (group)
        change(group, { ...pref, pins: pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id] })
    },
  }
}

export function OrderControl({ group, items }: { group: Group; items: Named[] }) {
  const { prefs, order, change, data } = useContext(Context)
  const [draft, setDraft] = useState<Preference>()
  const pref = prefs[group] ?? { by: 'archive' }
  const { by } = pref
  if (items.length < 2 || !data) return null
  const desc = descending(pref)
  const direction = pref.custom
    ? 'Inverti ordine personalizzato'
    : 'Inverti ordine · ' + directions(by)[desc ? 0 : 1]
  const reverse = () => change(group, reversed(data, group, pref))
  return (
    <>
      <div className="row order-tools">
        <label className="list-order">
          Ordina per
          <select
            value={by}
            onChange={(e) => {
              const next = primary(pref, e.target.value)
              if (next.by === 'manual')
                setDraft({
                  ...next,
                  manual: pref.manual?.length ? pref.manual : order(group, items).map((x) => x.id),
                })
              else change(group, next)
            }}
          >
            {Object.entries(choices(group)).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        {!basic(by) && (
          <button type="button" className="icon" title={direction} aria-label={direction} onClick={reverse}>
            {pref.custom ? <ArrowUpDown /> : desc ? <ArrowDown /> : <ArrowUp />}
          </button>
        )}
        <button type="button" onClick={() => setDraft(pref)}>
          <SlidersHorizontal />
          {by === 'manual' ? 'Riordina' : 'Personalizza'}
          {!!pref.then?.length && <span className="badge">{pref.then.length + 1}</span>}
          {!!pref.pins?.length && <Pin />}
        </button>
      </div>
      {draft && (
        <OrderEditor
          group={group}
          data={data}
          initial={draft}
          items={items}
          close={() => setDraft(undefined)}
          save={(p) => {
            change(group, p)
            setDraft(undefined)
          }}
        />
      )}
    </>
  )
}
