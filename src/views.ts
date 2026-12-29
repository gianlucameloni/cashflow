export type View = 'cards' | 'table'
// Pages whose list can be read as cards or as a table, in the order of the menu.
export const viewPages = [
  'accounts',
  'cards',
  'rates',
  'locks',
  'investments',
  'trades',
  'instruments',
  'dividends',
  'assets',
] as const
export type ViewPage = (typeof viewPages)[number]
// The general preference, plus the pages where a person chose the other view.
export type Views = Partial<Record<ViewPage | 'default', View>>

const key = 'list-view'
export function parseViews(json: string | null): Views {
  const views: Views = {}
  try {
    const saved = JSON.parse(json ?? '{}')
    for (const page of ['default', ...viewPages] as const)
      if (['cards', 'table'].includes(saved?.[page])) views[page] = saved[page]
  } catch {}
  return views
}
export const defaultView = (views: Views): View => views.default ?? 'cards'
export const viewOf = (views: Views, page: ViewPage): View => views[page] ?? defaultView(views)
export const exceptions = (views: Views) => viewPages.filter((p) => viewOf(views, p) !== defaultView(views))
// A page set back to the general view follows it again.
export function withView(views: Views, page: ViewPage, view: View): Views {
  const { [page]: _, ...rest } = views
  return view === defaultView(views) ? rest : { ...rest, [page]: view }
}

export function loadViews(): Views {
  try {
    return parseViews(localStorage.getItem(key))
  } catch {
    return {}
  }
}
export function saveViews(views: Views) {
  try {
    localStorage.setItem(key, JSON.stringify(views))
  } catch {}
}
