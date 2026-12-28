import { useState } from 'react'
import { Star } from 'lucide-react'
import { assignDefaults, cardUses, defaultKeys, keyNames, type DefaultKey } from './defaults'
import type { Account, Card, Props } from './types'
import { DraftActions, Modal } from './ui'

export function DefaultAccount({ data, save, item }: Props & { item: Account | Card }) {
  const saved = defaultKeys(data, item.id)
  const [keys, choose] = useState<DefaultKey[]>()
  const [busy, wait] = useState(false)
  const available = (Object.keys(keyNames) as DefaultKey[]).filter(
    (key) => !('limit' in item) || key === 'preferred' || cardUses.includes(key),
  )
  const others = (key: DefaultKey) => {
    const id = key === 'preferred' ? data.booking?.preferred : data.booking?.sources?.[key]
    return id === item.id ? undefined : [...data.accounts, ...data.cards].find((a) => a.id === id)?.name
  }
  function toggle(key: DefaultKey, on: boolean) {
    // A transfer needs two different accounts.
    const opposite = key === 'from' ? 'to' : key === 'to' ? 'from' : undefined
    const rest = keys!.filter((k) => k !== key && !(on && k === opposite))
    choose(on ? [...rest, key] : rest)
  }
  return (
    <>
      <button title={'Predefinito per ' + item.name} onClick={() => choose(saved)}>
        <Star size={15} fill={saved.length ? 'currentColor' : 'none'} />
        {saved.length
          ? 'Predefinito · ' + saved.map((key) => keyNames[key]).join(', ')
          : 'Usa come predefinito'}
      </button>
      {keys && (
        <Modal title={'Predefinito · ' + item.name} onClose={() => choose(undefined)}>
          <form
            className="fin-stack"
            onSubmit={async (e) => {
              e.preventDefault()
              wait(true)
              if (await save({ ...data, booking: assignDefaults(data, item.id, keys) })) choose(undefined)
              wait(false)
            }}
          >
            <p>Proponi {'limit' in item ? 'questa carta' : 'questo conto'} per:</p>
            {available.map((key) => (
              <label className="fin-check" key={key}>
                <input
                  type="checkbox"
                  checked={keys.includes(key)}
                  onChange={(e) => toggle(key, e.target.checked)}
                />
                <span>
                  {keyNames[key]}
                  {others(key) && <small className="fin-sub"> · ora {others(key)}</small>}
                </span>
              </label>
            ))}
            <small className="fin-sub">
              Puoi sempre cambiare la scelta nel singolo movimento. Quelli già salvati restano invariati.
            </small>
            <DraftActions pending={[...keys].sort().join() !== [...saved].sort().join()}>
              <button className="primary" disabled={busy}>
                Salva
              </button>
            </DraftActions>
          </form>
        </Modal>
      )}
    </>
  )
}
