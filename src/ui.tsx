import { useMobileBack } from './mobile'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
  type RefObject,
} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CircleHelp, ChevronLeft, ChevronRight, Eye, EyeOff, X } from 'lucide-react'
import { shift, local } from './model'
import type { ECharts } from 'echarts'
export const labelDate = (
  date: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) => local(date).toLocaleDateString('it-IT', opts)
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const position = () => {
      const anchor = button.current?.getBoundingClientRect()
      const box = tip.current
      if (!anchor || !box) return
      const above = anchor.top - box.offsetHeight - 4
      const below = anchor.bottom + 4
      box.style.left = Math.max(12, Math.min(anchor.left, innerWidth - box.offsetWidth - 12)) + 'px'
      box.style.top = Math.max(8, below + box.offsetHeight < innerHeight ? below : above) + 'px'
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])
  return (
    <>
      <button
        ref={button}
        type="button"
        className="icon help-trigger"
        aria-label={'Guida · ' + label}
        aria-describedby={id}
        popoverTarget={id}
      >
        <CircleHelp />
      </button>
      <span
        id={id}
        ref={tip}
        role="tooltip"
        popover="auto"
        className="help-tip"
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {children}
      </span>
    </>
  )
}

export function AccountNotice({ children, onOpen }: { children: ReactNode; onOpen: () => void }) {
  return (
    <div className="account-notice between">
      <span>{children}</span>
      <button type="button" onClick={onOpen}>
        Vai ai conti
      </button>
    </div>
  )
}

export function Month({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="month">
      <button aria-label="Mese precedente" onClick={() => setMonth(shift(month, -1))}>
        <ChevronLeft />
      </button>
      <label>
        {labelDate(month + '-01', { month: 'long', year: 'numeric' })}
        <input
          aria-label="Mese"
          type="month"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </label>
      <button aria-label="Mese successivo" onClick={() => setMonth(shift(month, 1))}>
        <ChevronRight />
      </button>
    </div>
  )
}
export const ScreenContext = createContext({ error: '', privateMode: false })

export function PrivateInput(props: ComponentPropsWithoutRef<'input'>) {
  const { privateMode } = useContext(ScreenContext)
  const [visible, reveal] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!visible) return
    const hide = () => reveal(false)
    const timer = window.setTimeout(hide, 10000)
    window.addEventListener('blur', hide)
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [visible])
  return (
    <span
      className="private-field"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) reveal(false)
      }}
    >
      <input {...props} ref={input} data-revealed={visible || undefined} />
      {privateMode && (
        <button
          type="button"
          className="icon"
          aria-label={visible ? 'Nascondi valore' : 'Mostra valore per 10 secondi'}
          onClick={() => {
            reveal(!visible)
            input.current?.focus()
          }}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      )}
    </span>
  )
}

// Keep the initial values in the dialog while a preview replaces its form.
// FormData would miss unnamed controls, including colors and unchecked boxes.
type DraftState = { key?: string; initial?: string; changed: boolean }
const DraftContext = createContext<RefObject<DraftState> | null>(null)

function formValues(form: HTMLFormElement) {
  return JSON.stringify(
    Array.from(
      form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input, select, textarea',
      ),
      (field) => {
        if (field instanceof HTMLInputElement && ['checkbox', 'radio'].includes(field.type))
          return field.checked
        return field.value
      },
    ),
  )
}

export function DraftActions({
  children,
  error,
  pending,
}: {
  children: ReactNode
  error?: string
  pending?: boolean
}) {
  const draft = useContext(DraftContext)
  const bar = useRef<HTMLDivElement>(null)
  const [changed, setChanged] = useState(false)
  // Recheck after React updates (presets, splits, added rows) and native edits
  // in uncontrolled fields. Reverting the values also clears the Back guard.
  useLayoutEffect(() => {
    const form = bar.current?.closest('form')
    if (!draft) return
    if (!form) {
      setChanged(draft.current.changed)
      return
    }
    const check = () => {
      const current = formValues(form)
      const state = draft.current
      const key = form.dataset.draftKey
      if (state.initial === undefined || state.key !== key) {
        state.initial = current
        state.key = key
      }
      state.changed = current !== state.initial
      setChanged(state.changed)
    }
    check()
    form.addEventListener('input', check)
    form.addEventListener('change', check)
    return () => {
      form.removeEventListener('input', check)
      form.removeEventListener('change', check)
    }
  })
  return (
    <div className="draft-actions" ref={bar}>
      {error && (
        <div role="alert" className="negative">
          {error}
        </div>
      )}
      <span className="draft-notice" aria-live="polite">
        {(pending ?? changed) && 'Modifiche non salvate'}
      </span>
      <div className="between">{children}</div>
    </div>
  )
}

export function Modal({
  sheet = false,
  title,
  onClose,
  children,
}: {
  sheet?: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const opener = useRef(document.activeElement)
  const draft = useRef<DraftState>({ changed: false })
  const { error } = useContext(ScreenContext)
  useMobileBack(true, () => {
    if (!draft.current.changed || confirm('Scartare le modifiche non salvate?')) onClose()
  })
  useEffect(() => {
    // Radix listens on document capture. Let the browser dismiss the picker first.
    function handlePickerEscape(event: KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        (document.querySelector('.modal .help-tip:popover-open') ||
          (CSS.supports('selector(select:open)') && document.querySelector('.modal select:open')))
      ) {
        event.stopPropagation()
      }
    }
    window.addEventListener('keydown', handlePickerEscape, true)
    return () => window.removeEventListener('keydown', handlePickerEscape, true)
  }, [])
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content
          className={sheet ? 'modal panel sheet' : 'modal panel'}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (
              event.target instanceof Element &&
              event.target.matches('input[role="combobox"][aria-expanded="true"]')
            )
              event.preventDefault()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (opener.current instanceof HTMLElement && opener.current.isConnected)
              opener.current.focus({ preventScroll: true })
          }}
        >
          <div className="between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon" aria-label="Chiudi">
              <X />
            </Dialog.Close>
          </div>
          {error && (
            <div role="alert" className="save-error">
              {error}
            </div>
          )}
          <DraftContext.Provider value={draft}>{children}</DraftContext.Provider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Chart({
  option,
  height = 260,
  onClick,
}: {
  option: any
  height?: number
  onClick?: (params: any) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let chart: ECharts | undefined,
      disposed = false
    const observer = new ResizeObserver(() => chart?.resize())
    import('echarts').then((e) => {
      if (disposed || !ref.current) return
      chart = e.init(ref.current)
      observer.observe(ref.current)
      const dark = document.documentElement.classList.contains('dark')
      chart.setOption({
        color: ['#128677', '#7468dc', '#ed9c58', '#5089df', '#e27289', '#85baa6', '#b899de'],
        textStyle: { fontFamily: 'Inter, sans-serif', color: dark ? '#b9cccb' : '#637379' },
        ...option,
        ...(option.tooltip ? { tooltip: { ...option.tooltip, renderMode: 'richText', confine: true } } : {}),
      })
      if (onClick) chart.on('click', onClick)
    })
    return () => {
      disposed = true
      observer.disconnect()
      chart?.dispose()
    }
  }, [option, onClick])
  return <div className="chart" ref={ref} style={{ height, width: '100%', minWidth: 0 }} />
}
