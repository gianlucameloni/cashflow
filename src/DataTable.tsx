import { Fragment, useEffect, useId, useState, type ReactNode, type RefObject } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, LayoutGrid, Pin, PinOff, Table2 } from 'lucide-react'
import { useSorting } from './ListOrderControl'
import type { Group, Named } from './listOrder'
import './dataTable.css'

export type View = 'cards' | 'table'
const key = 'list-view'
function read(): Record<string, unknown> {
  try {
    return Object(JSON.parse(localStorage.getItem(key) ?? '{}'))
  } catch {
    return {}
  }
}

// The choice belongs to this browser and to a single page, like the order of its list.
export function useView(page: string) {
  const [view, set] = useState<View>(() => (read()[page] === 'table' ? 'table' : 'cards'))
  function change(next: View) {
    set(next)
    try {
      localStorage.setItem(key, JSON.stringify({ ...read(), [page]: next }))
    } catch {}
  }
  return [view, change] as const
}

export function ViewToggle({ view, change }: { view: View; change: (view: View) => void }) {
  return (
    <div className="view-toggle" role="group" aria-label="Vista">
      <button type="button" aria-pressed={view === 'cards'} onClick={() => change('cards')}>
        <LayoutGrid />
        Schede
      </button>
      <button type="button" aria-pressed={view === 'table'} onClick={() => change('table')}>
        <Table2 />
        Tabella
      </button>
    </div>
  )
}

export type Column<T> = {
  key: string
  label: string
  // Criterion of the shared list order. A column without one cannot be sorted.
  by?: string
  // 0 and 1 on phones, 2 from tablets, 3 on wide screens. Very large text stacks 0 and 1.
  // Columns 2 and 3 move to the expanded row when there is no room.
  level: 0 | 1 | 2 | 3
  num?: boolean
  // Shown under the name, instead of among the details, when the column is hidden.
  underName?: boolean
  cell: (item: T) => ReactNode
  total?: ReactNode
}
export type RowGroup<T> = { key: string; title: ReactNode; rows: T[] }

export function Pairs({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <dl className={'data-pairs ' + className}>{children}</dl>
}
export function Pair({ label, children, level }: { label: string; children: ReactNode; level?: number }) {
  return (
    <div className={level ? 'when-hidden-' + level : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export function DataTable<T extends Named>({
  label,
  group,
  name,
  sub,
  columns,
  rows,
  groups,
  footer,
  details,
  focusId,
  focusRef,
}: {
  label: string
  group: Group
  name: string
  sub?: (item: T) => ReactNode
  columns: Column<T>[]
  rows: T[]
  groups?: RowGroup<T>[]
  footer: string
  details: (item: T) => ReactNode
  focusId?: string
  focusRef?: RefObject<HTMLElement | null>
}) {
  const base = useId()
  const { sorted, sort, pins, togglePin } = useSorting(group)
  const [open, setOpen] = useState(() => new Set(focusId ? [focusId] : []))
  useEffect(() => {
    if (focusId) setOpen((ids) => new Set(ids).add(focusId))
  }, [focusId])
  const toggle = (id: string) =>
    setOpen((ids) => {
      const next = new Set(ids)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const style = (c: Column<T>) => 'level-' + c.level + (c.num ? ' num' : '')
  const span = columns.length + 2
  const heading = (title: string, by?: string) => {
    if (!by) return title
    const state = sorted(by)
    const Icon = state === 'other' ? ArrowUpDown : state === 'descending' ? ArrowDown : ArrowUp
    return (
      <button type="button" onClick={() => sort(by)}>
        {title}
        {state && <Icon />}
      </button>
    )
  }
  // With very large text the main values sit under the name, each with its label.
  const stacked = (value: (c: Column<T>) => ReactNode) =>
    columns
      .filter((c) => c.level < 2 && value(c) !== undefined)
      .map((c) => (
        <span key={c.key} className="when-hidden-1">
          <small>{c.label}</small>
          {value(c)}
        </span>
      ))
  const row = (item: T) => {
    const expanded = open.has(item.id)
    const pinned = pins.includes(item.id)
    const id = base + item.id
    return (
      <Fragment key={item.id}>
        <tr
          className={expanded ? 'data-row expanded' : 'data-row'}
          tabIndex={-1}
          ref={
            focusRef && item.id === focusId
              ? (el) => {
                  focusRef.current = el
                }
              : undefined
          }
        >
          <th scope="row">
            <span>
              {item.name}
              {pinned && <Pin role="img" aria-label="Fissato in alto" />}
            </span>
            {sub?.(item)}
            {columns
              .filter((c) => c.underName)
              .map((c) => (
                <small key={c.key} className={'when-hidden-' + c.level}>
                  {c.cell(item)}
                </small>
              ))}
            {stacked((c) => c.cell(item))}
          </th>
          {columns.map((c) => (
            <td key={c.key} className={style(c)}>
              {c.cell(item)}
            </td>
          ))}
          <td className="data-expand">
            <button
              type="button"
              className="icon"
              aria-label={'Dettagli di ' + item.name}
              aria-expanded={expanded}
              aria-controls={expanded ? id : undefined}
              onClick={() => toggle(item.id)}
            >
              <ChevronDown />
            </button>
          </td>
        </tr>
        {expanded && (
          <tr className="data-details" id={id}>
            <td colSpan={span}>
              <div className="stack">
                <Pairs className="hidden-columns">
                  {columns
                    .filter((c) => c.level > 1 && !c.underName)
                    .map((c) => (
                      <Pair key={c.key} label={c.label} level={c.level}>
                        {c.cell(item)}
                      </Pair>
                    ))}
                </Pairs>
                {details(item)}
                {rows.length > 1 && (
                  <div>
                    <button type="button" className="ghost" onClick={() => togglePin(item.id)}>
                      {pinned ? <PinOff /> : <Pin />}
                      {pinned ? 'Togli dagli elementi fissati' : 'Fissa in alto'}
                    </button>
                  </div>
                )}
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    )
  }
  return (
    <div className="data-table">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col" aria-sort={sorted('name')}>
              {heading(name, 'name')}
            </th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={style(c)} aria-sort={c.by ? sorted(c.by) : undefined}>
                {heading(c.label, c.by)}
              </th>
            ))}
            <td className="data-expand" />
          </tr>
        </thead>
        {groups ? (
          groups.map((g) => (
            <tbody key={g.key}>
              <tr className="data-group">
                <th scope="rowgroup" colSpan={span}>
                  {g.title}
                </th>
              </tr>
              {g.rows.map(row)}
            </tbody>
          ))
        ) : (
          <tbody>{rows.map(row)}</tbody>
        )}
        {columns.some((c) => c.total !== undefined) && (
          <tfoot>
            <tr>
              <th scope="row">
                {footer}
                {stacked((c) => c.total)}
              </th>
              {columns.map((c) => (
                <td key={c.key} className={style(c)}>
                  {c.total}
                </td>
              ))}
              <td className="data-expand" />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}
