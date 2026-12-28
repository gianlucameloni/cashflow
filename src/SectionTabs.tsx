import { useRef, type KeyboardEvent } from 'react'
import type { Section } from './pages'

export const tabId = (page: string) => 'tab-' + page
export function SectionTabs({
  section,
  page,
  go,
}: {
  section: Section
  page: string
  go: (page: string) => void
}) {
  const list = useRef<HTMLDivElement>(null)
  function move(e: KeyboardEvent) {
    const tabs = [...list.current!.querySelectorAll<HTMLElement>('[role=tab]')]
    const index = tabs.indexOf(document.activeElement as HTMLElement)
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[e.key]
    if (next === undefined) return
    e.preventDefault()
    tabs[next].focus()
  }
  // A long row of tabs would hide its last entries on a phone. Use the platform list there.
  const long = section.pages.length > 3
  return (
    <div className={long ? 'section-tabs long' : 'section-tabs'}>
      <div role="tablist" aria-label={section.label} ref={list} onKeyDown={move}>
        {section.pages.map((p) => (
          <button
            key={p.id}
            id={tabId(p.id)}
            role="tab"
            aria-selected={p.id === page}
            aria-controls="page-content"
            tabIndex={p.id === page ? 0 : -1}
            onClick={() => go(p.id)}
          >
            {p.tab}
          </button>
        ))}
      </div>
      {long && (
        <label>
          {section.label}
          <select value={page} onChange={(e) => go(e.target.value)}>
            {section.pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.tab}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
