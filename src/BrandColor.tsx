import { useContext, useId, useState, type CSSProperties } from 'react'
import { Check, Palette } from 'lucide-react'
import { MarkDraftChanged, Modal } from './ui'
import { brandGroups, foreground, rgb, searchBrands, suggestBrands, type BrandGroup } from './brandColors'
import './brandColor.css'

export const defaultColor = '#137f7b'

export function brandStyle(color = defaultColor) {
  const ink = foreground(color)
  return {
    '--card-color': color,
    '--card-ink': ink,
    '--card-tint': ink === '#000' ? '#fff' : '#000',
  } as CSSProperties
}

export function BrandColor({
  color = defaultColor,
  hints,
  group,
  set,
}: {
  color?: string
  hints: string[]
  group: BrandGroup
  set: (color: string) => void
}) {
  const id = useId()
  const [open, show] = useState(false)
  const [query, search] = useState('')
  const suggested = suggestBrands(hints)
  const groups = [group, ...brandGroups.filter((g) => g !== group)]
  const first = query.trim() ? [] : suggested
  const results = open
    ? [
        { group: 'Suggeriti', items: first },
        ...groups.map((g) => ({ group: g, items: searchBrands(g, query).filter((b) => !first.includes(b)) })),
      ]
    : []
  const markChanged = useContext(MarkDraftChanged)
  function select(hex: string) {
    if (hex !== current) {
      markChanged()
      set(hex)
    }
    show(false)
  }
  const current = color.toLowerCase()
  function swatch(hex: string) {
    return (
      <span className="brand-swatch" style={brandStyle(hex)} aria-hidden="true">
        {current === hex && <Check size={16} />}
      </span>
    )
  }
  return (
    <div className="brand-field">
      <div className="between">
        <label htmlFor={id}>Colore</label>
        <small aria-live="polite">{rgb(color)}</small>
      </div>
      <div className="brand-controls">
        <input
          type="color"
          id={id}
          value={color}
          title="Scegli un colore manualmente"
          onChange={(e) => set(e.target.value)}
        />
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            search('')
            show(true)
          }}
        >
          <Palette size={17} /> Colori dei marchi
        </button>
      </div>
      {suggested.map(({ name, colors }) => (
        <button
          type="button"
          className="brand-suggestion"
          key={name}
          aria-pressed={colors[0] === current}
          onClick={() => select(colors[0])}
        >
          {swatch(colors[0])} {colors[0] === current ? name : 'Usa ' + name}
        </button>
      ))}
      {open && (
        <Modal title="Colori dei marchi" onClose={() => show(false)}>
          <div className="brand-picker">
            <label>
              Cerca banca, carta o broker
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="Es. Fineco, Amex, Directa"
                autoComplete="off"
              />
            </label>
            <small>Seleziona un colore per applicarlo. Nome e dati restano invariati.</small>
            <div className="brand-results" key={query}>
              {results.every((g) => !g.items.length) && (
                <p role="status">
                  Nessun marchio trovato. Prova un altro nome o scegli il colore manualmente.
                </p>
              )}
              {results.map(
                ({ group, items }) =>
                  items.length > 0 && (
                    <section key={group}>
                      <h3>{group}</h3>
                      {items.map(({ name, colors }) => (
                        <div className="brand-row" key={name}>
                          {colors.map((hex, i) => (
                            <button
                              type="button"
                              key={hex}
                              title={name + ' · ' + rgb(hex)}
                              aria-label={name + ' · ' + rgb(hex)}
                              aria-pressed={hex === current}
                              onClick={() => select(hex)}
                            >
                              {swatch(hex)}
                              {i === 0 && (
                                <span>
                                  {name}
                                  <small>{rgb(hex)}</small>
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      ))}
                    </section>
                  ),
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
