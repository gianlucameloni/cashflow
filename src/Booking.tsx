import { useListOrder } from './ListOrderControl'
import { DraftActions } from './ui'
import { useState } from 'react'
import type { Props, Move } from './types'
import { today } from './model'
import { cardUses, useNames, type DefaultUse } from './defaults'
import {
  afterDays,
  immediate,
  bookingDate,
  type BookingSettings,
  type BookingRule,
  type Posting,
} from './posting'
const pretty = (date: string) => date.split('-').reverse().join('/')

export function Booking({ data, save }: Props) {
  const [saved, markSaved] = useState<BookingSettings>(
    data.booking ?? { defaults: immediate, instruments: {} },
  )
  const [settings, update] = useState<BookingSettings>(saved)
  const [id, select] = useState('')
  const [message, tell] = useState('')
  const [busy, wait] = useState(false)
  const order = useListOrder()
  const sources = [...order('accounts', data.accounts), ...order('cards', data.cards)].filter(
    (a) => !a.archived,
  )
  const rule = settings.instruments[id] ?? settings.defaults
  function patch(changes: Partial<BookingSettings>) {
    update({ ...settings, ...changes })
    tell('')
  }
  function change(part: Partial<BookingRule>) {
    const next = { ...rule, ...part }
    patch(id ? { instruments: { ...settings.instruments, [id]: next } } : { defaults: next })
  }
  const sourceOf = (use: DefaultUse) => settings.sources?.[use]
  function assign(use: DefaultUse, id: string) {
    const next = { ...settings.sources, [use]: id || undefined }
    // A transfer needs two different accounts.
    if (id && use === 'from' && next.to === id) next.to = undefined
    if (id && use === 'to' && next.from === id) next.from = undefined
    patch({ sources: next })
  }
  // Keep showing a saved choice after its account is archived.
  const choices = (chosen?: string, banks = false) =>
    [...order('accounts', data.accounts), ...(banks ? [] : order('cards', data.cards))]
      .filter((a) => !a.archived || a.id === chosen)
      .map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
          {a.archived ? ' · Archiviato' : ''}
        </option>
      ))
  const options = sources.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ))
  return (
    <form
      className="panel fin-stack fin-booking"
      onSubmit={async (e) => {
        e.preventDefault()
        wait(true)
        if (await save({ ...data, booking: settings })) {
          markSaved(settings)
          tell('Preferenze salvate.')
        }
        wait(false)
      }}
    >
      <h2>Nuovi movimenti</h2>
      <p>
        Le preferenze si applicano ai nuovi inserimenti. Le operazioni e le serie già salvate mantengono le
        proprie condizioni.
      </p>
      <h2>Conti predefiniti</h2>
      <div className="fin-fields">
        {(Object.keys(useNames) as DefaultUse[]).map((use) => (
          <label key={use}>
            {useNames[use]}
            <select value={sourceOf(use) ?? ''} onChange={(e) => assign(use, e.target.value)}>
              <option value="">{use === 'to' ? 'Scegli ogni volta' : 'Come per tutto il resto'}</option>
              {choices(sourceOf(use), !cardUses.includes(use))}
            </select>
          </label>
        ))}
        <label>
          Tutto il resto
          <select
            value={settings.preferred ?? ''}
            onChange={(e) => patch({ preferred: e.target.value || undefined })}
          >
            <option value="">Primo conto attivo</option>
            {choices(settings.preferred)}
          </select>
        </label>
        <small className="fin-wide">
          Vengono proposti nei nuovi movimenti e nelle pagine che chiedono un conto. Puoi sempre cambiarli. I
          conti archiviati o non ancora attivi vengono saltati.
        </small>
      </div>
      <label className="fin-check">
        <input
          type="checkbox"
          checked={!!settings.suggest}
          onChange={(e) => patch({ suggest: e.target.checked })}
        />
        Suggerisci conto e categoria dalla descrizione degli ultimi acquisti
      </label>
      <h2>Contabilizzazione</h2>
      <label>
        Regole per
        <select value={id} onChange={(e) => select(e.target.value)}>
          <option value="">Tutti gli strumenti</option>
          {options}
        </select>
      </label>
      {id && (
        <label className="fin-check">
          <input
            type="checkbox"
            checked={!!settings.instruments[id]}
            onChange={(e) => {
              const instruments = { ...settings.instruments }
              if (e.target.checked) instruments[id] = { ...settings.defaults }
              else delete instruments[id]
              patch({ instruments })
            }}
          />
          Personalizza per questo strumento
        </label>
      )}
      <fieldset className="fin-fields" disabled={!!id && !settings.instruments[id]}>
        {(['outgoing', 'incoming'] as const).map((key) => (
          <label key={key}>
            {key === 'outgoing' ? 'Uscite e giroconti' : 'Entrate e rimborsi'}
            <select value={rule[key]} onChange={(e) => change({ [key]: e.target.value })}>
              <option value="confirmed">Contabilizzato</option>
              <option value="pending">In attesa</option>
            </select>
          </label>
        ))}
        <label className="fin-check fin-wide">
          <input
            type="checkbox"
            checked={rule.days !== undefined}
            onChange={(e) => change({ days: e.target.checked ? 2 : undefined })}
          />
          Contabilizza automaticamente le operazioni in attesa
        </label>
        {rule.days !== undefined && (
          <>
            <label>
              Giorni di attesa
              <input
                type="number"
                min={0}
                max={365}
                required
                value={rule.days}
                onChange={(e) => change({ days: +e.target.value })}
              />
            </label>
            <label>
              Conteggio
              <select
                value={rule.weekdays ? 'week' : 'all'}
                onChange={(e) => change({ weekdays: e.target.value === 'week' })}
              >
                <option value="all">Giorni solari</option>
                <option value="week">Da lunedì a venerdì</option>
              </select>
            </label>
            <small className="fin-wide">
              La data è una stima. Le festività infrasettimanali sono incluse. La conferma della banca
              richiede un abbinamento.
            </small>
          </>
        )}
        <label>
          Avvisa dopo (giorni solari)
          <input
            type="number"
            min={1}
            max={365}
            placeholder="Nessun avviso"
            value={rule.remind ?? ''}
            onChange={(e) => change({ remind: e.target.value ? +e.target.value : undefined })}
          />
        </label>
        {(!id || data.cards.some((c) => c.id === id)) && (
          <label>
            Estratto della carta in base a
            <select
              value={rule.byBooking ? 'post' : 'purchase'}
              onChange={(e) => change({ byBooking: e.target.value === 'post' })}
            >
              <option value="purchase">Data di acquisto</option>
              <option value="post">Data di contabilizzazione</option>
            </select>
          </label>
        )}
      </fieldset>
      <DraftActions pending={JSON.stringify(settings) !== JSON.stringify(saved)}>
        <button className="primary" disabled={busy}>
          Salva preferenze
        </button>
        <span role="status">{message}</span>
      </DraftActions>
    </form>
  )
}

export function Timing({
  item,
  change,
  rule,
}: {
  item: Move
  change: (p: Posting) => void
  rule: BookingRule
}) {
  const p = item.posting ?? {}
  const due = bookingDate(item, item.start)
  const mode = p.date ? 'date' : p.days !== undefined ? 'auto' : 'manual'
  return (
    <div className="fin-wide fin-stack broker-dates">
      <label>
        Contabilizzazione
        <select
          value={mode}
          onChange={(e) =>
            change({
              ...p,
              date: e.target.value === 'date' ? (due ?? item.start) : undefined,
              days: e.target.value === 'auto' ? (rule.days ?? 2) : undefined,
              weekdays: rule.weekdays,
            })
          }
        >
          <option value="manual">Attendi conferma manuale</option>
          <option value="auto">Automatica dopo un intervallo</option>
          {!item.frequency && <option value="date">Automatica in una data</option>}
        </select>
      </label>
      {mode === 'date' && (
        <label>
          Data prevista
          <input
            type="date"
            min={item.start}
            required
            value={p.date}
            onChange={(e) => change({ ...p, date: e.target.value })}
          />
        </label>
      )}
      {mode === 'auto' && (
        <div className="fin-fields">
          <label>
            Giorni di attesa
            <input
              type="number"
              min={0}
              max={365}
              required
              value={p.days}
              onChange={(e) => change({ ...p, days: +e.target.value })}
            />
          </label>
          <label>
            Conteggio
            <select
              value={p.weekdays ? 'week' : 'all'}
              onChange={(e) => change({ ...p, weekdays: e.target.value === 'week' })}
            >
              <option value="all">Giorni solari</option>
              <option value="week">Da lunedì a venerdì</option>
            </select>
          </label>
        </div>
      )}
      {mode === 'manual' && !item.frequency && item.start <= today() && (
        <button type="button" onClick={() => change({ ...p, date: afterDays(today(), 2) })}>
          Contabilizza fra 2 giorni
        </button>
      )}
      <small>
        {due
          ? 'Contabilizzazione automatica il ' +
            pretty(due) +
            (item.frequency ? ' per la prima occorrenza. Il ritardo si applica a ogni scadenza.' : '.')
          : 'Resterà in attesa fino alla conferma o all’abbinamento con la banca.'}
      </small>
    </div>
  )
}
