import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { useMobileBack } from './mobile'

// Suggestions never constrain the value. Only a deliberate selection replaces what was typed.
export function SuggestionField({
  label,
  value,
  options,
  onChange,
  placeholder,
  required,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
  placeholder?: string
  required?: boolean
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<'all' | 'filter' | null>(null)
  const [active, highlight] = useState(-1)
  const query = value.trim().toLocaleLowerCase('it')
  const items =
    mode === 'filter' && query ? options.filter((o) => o.toLocaleLowerCase('it').includes(query)) : options
  const open = !!mode && !!items.length
  const close = () => {
    setMode(null)
    highlight(-1)
  }
  useMobileBack(open, close)
  function select(option: string) {
    onChange(option)
    close()
  }

  // The dialog scrolls independently of the page. Keep the menu in the top layer
  // and use the space above the input when a mobile keyboard covers the bottom.
  useLayoutEffect(() => {
    const field = input.current
    const menu = list.current
    if (!field || !menu) return
    const viewport = window.visualViewport
    const position = () => {
      const rect = field.getBoundingClientRect()
      const top = viewport?.offsetTop ?? 0
      const bottom = top + (viewport?.height ?? innerHeight)
      const above = rect.top - top - 12
      const below = bottom - rect.bottom - 12
      const style = menu.style
      style.left = rect.left + 'px'
      style.width = rect.width + 'px'
      style.maxHeight = 'min(45dvh, 22rem, ' + Math.max(0, above, below) + 'px)'
      const height = menu.offsetHeight
      style.top = (below < height && above > below ? rect.top - height - 5 : rect.bottom + 5) + 'px'
    }
    if (!menu.matches(':popover-open')) menu.showPopover()
    position()
    window.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    return () => {
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
    }
  }, [open, items.length])
  useLayoutEffect(() => {
    if (active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <>
      <label>
        {label}
        <input
          ref={input}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
          className={options.length ? 'suggest-field' : undefined}
          required={required}
          value={value}
          placeholder={placeholder}
          onClick={() => {
            if (open) close()
            else {
              setMode('all')
              highlight(options.indexOf(value))
            }
          }}
          onBlur={close}
          onChange={(e) => {
            const next = e.target.value
            onChange(next)
            highlight(-1)
            setMode(options.includes(next) ? null : 'filter')
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape' && open) {
              e.preventDefault()
              close()
            } else if (e.key === 'Enter' && open) {
              e.preventDefault()
              if (active >= 0) select(items[active])
              else close()
            } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
              e.preventDefault()
              if (!open) setMode('all')
              const length = open ? items.length : options.length
              const index = open ? active : options.indexOf(value)
              highlight(e.key === 'ArrowDown' ? (index + 1) % length : index <= 0 ? length - 1 : index - 1)
            }
          }}
        />
      </label>
      {open && (
        <div
          id={id}
          ref={list}
          role="listbox"
          aria-label={'Suggerimenti · ' + label}
          popover="manual"
          className="suggest-menu"
          onMouseDown={(e) => e.preventDefault()}
        >
          {items.map((option, i) => (
            <div
              key={option}
              id={id + '-' + i}
              role="option"
              aria-selected={value === option}
              className={i === active ? 'active' : undefined}
              onClick={() => select(option)}
            >
              {option}
              {value === option && <Check size={16} aria-hidden="true" />}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
