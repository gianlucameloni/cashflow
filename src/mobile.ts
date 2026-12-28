import { flushSync } from 'react-dom'
import { useEffect, useRef } from 'react'

// One same-URL entry for the whole stack. Back dismisses the top layer
// before the browser can change the underlying route or lose a draft.
const layers: Array<() => void> = []
function guard() {
  if (!history.state?.cashflowLayer) history.pushState({ cashflowLayer: true }, '')
}
function back() {
  if (history.state?.cashflowLayer) return
  flushSync(() => layers.at(-1)?.())
  if (layers.length) guard()
}
export function useMobileBack(open: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open || !matchMedia('(max-width: 960px), (pointer: coarse)').matches) return
    const dismiss = () => latest.current()
    layers.push(dismiss)
    guard()
    window.addEventListener('popstate', back)
    return () => {
      layers.splice(layers.indexOf(dismiss), 1)
      if (!layers.length) {
        window.removeEventListener('popstate', back)
        if (history.state?.cashflowLayer) history.back()
      }
    }
  }, [open])
}

// Opening a dialog while the menu closes would let the pending Back dismiss it.
export function afterLayers(run: () => void) {
  if (history.state?.cashflowLayer) window.addEventListener('popstate', run, { once: true })
  else run()
}

export function navigateTo(page: string) {
  // Selecting a destination from the menu consumes its temporary entry.
  if (history.state?.cashflowLayer && location.hash !== '#' + page) history.replaceState(null, '', '#' + page)
  else location.hash = page
}
