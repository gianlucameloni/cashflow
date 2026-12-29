import { useState } from 'react'
import { ViewToggle } from './DataTable'
import { pages } from './pages'
import type { Props } from './types'
import { defaultView, exceptions, loadViews, saveViews, viewPages, type View, type ViewPage } from './views'

const names = { cards: 'Schede', table: 'Tabella' }
const title = (id: ViewPage) => pages.find((p) => p.id === id)!.title

export function Display({ go }: Pick<Props, 'go'>) {
  const [views, set] = useState(loadViews)
  const general = defaultView(views)
  const other = general === 'table' ? 'cards' : 'table'
  const different = exceptions(views)
  // The general choice applies everywhere, so it also clears the pages set one by one.
  function choose(view: View) {
    const next = { default: view }
    set(next)
    saveViews(next)
  }
  return (
    <section className="panel stack">
      <div className="between">
        <h2>Vista degli elenchi</h2>
        <ViewToggle label="Vista preferita" view={general} change={choose} />
      </div>
      <p>
        La scelta vale subito per {viewPages.map(title).join(', ')}. In ogni pagina puoi comunque passare
        all’altra vista.
      </p>
      <div role="status" className="stack">
        {!!different.length && (
          <>
            <h3>Pagine con vista {names[other]}</h3>
            <div className="row">
              {different.map((id) => (
                <button key={id} onClick={() => go(id)}>
                  {title(id)}
                </button>
              ))}
              <button className="ghost" onClick={() => choose(general)}>
                Usa {names[general]} ovunque
              </button>
            </div>
          </>
        )}
      </div>
      <small>
        La preferenza resta in questo browser. Su un altro dispositivo puoi sceglierne una diversa.
      </small>
    </section>
  )
}
