import { Fragment, useEffect, useId, useState, type ReactNode, type RefObject } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, LayoutGrid, Pin, PinOff, Table2 } from 'lucide-react'
import { useSorting } from './ListOrderControl'
import { compareFields, type Field, type Group, type Named } from './listOrder'
import { loadViews, saveViews, viewOf, withView, type View, type ViewPage } from './views'
import './dataTable.css'

// The choice belongs to this browser, like the order of the lists.
export function useView(page: ViewPage) {
  const [view, set] = useState(() => viewOf(loadViews(), page))
  function change(next: View) {
    set(next)
    saveViews(withView(loadViews(), page, next))
  }
  return [view, change] as const
}

export function ViewToggle({
  view,
  change,
  label = 'Vista',
}: {
  view: View
  change: (view: View) => void
  label?: string
}) {
  return (
    <div className="view-toggle" role="group" aria-label={label}>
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
  // Lists without a shared order sort by this value inside the table.
  value?: (item: T) => Field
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

type Sort = { by: string; desc: boolean }
function sortRows<T extends Named>(items: T[], columns: Column<T>[], sort?: Sort) {
  if (!sort) return items
  const value = sort.by === 'name' ? (x: T) => x.name : columns.find((c) => c.key === sort.by)?.value
  return value ? [...items].sort((a, b) => compareFields(value(a), value(b), sort.desc)) : items
}

export function DataTable<T extends Named>({
  label,
  group,
  initial,
  limit,
  name,
  title = (item) => item.name,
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
  // With a group, headings and pins drive the shared order and rows arrive sorted.
  // Without one, the table sorts the rows until the page closes.
  group?: Group
  initial?: Sort
  limit?: number
  name: string
  // Tells apart rows with the same name when a screen reader lists their buttons.
  title?: (item: T) => string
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
  const shared = useSorting(group)
  const [local, setLocal] = useState(initial)
  const { pins, togglePin } = shared
  const sorted = (by: string) =>
    group
      ? shared.sorted(by)
      : local?.by !== by
        ? undefined
        : local.desc
          ? ('descending' as const)
          : ('ascending' as const)
  const sort = (by: string) => {
    if (group) return shared.sort(by)
    const numeric = !!columns.find((c) => c.key === by)?.num
    setLocal({ by, desc: local?.by === by ? !local.desc : numeric })
  }
  const sortKey = (c: Column<T>) => (group ? c.by : c.value && c.key)
  const arrange = (items: T[]) => (group ? items : sortRows(items, columns, local)).slice(0, limit)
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
              aria-label={'Dettagli di ' + title(item)}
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
                {group && rows.length > 1 && (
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
              <th key={c.key} scope="col" className={style(c)} aria-sort={sorted(sortKey(c) ?? '')}>
                {heading(c.label, sortKey(c))}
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
              {arrange(g.rows).map(row)}
            </tbody>
          ))
        ) : (
          <tbody>{arrange(rows).map(row)}</tbody>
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
