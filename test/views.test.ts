import { expect, it } from 'vitest'
import { compareFields } from '../src/listOrder'
import { exceptions, parseViews, viewOf, withView } from '../src/views'
import { termAt } from '../src/yields'
import type { Rate } from '../src/yieldTypes'

it('legge le scelte salvate prima della preferenza generale e scarta quelle non valide', () => {
  const views = parseViews('{"accounts":"table","locks":"cards","cards":"griglia","altro":"table"}')
  expect(views).toEqual({ accounts: 'table', locks: 'cards' })
  expect(viewOf(views, 'accounts')).toBe('table')
  expect(viewOf(views, 'trades')).toBe('cards')
  expect(exceptions(views)).toEqual(['accounts'])
  for (const broken of [null, 'null', '[]', '{', '3']) expect(parseViews(broken)).toEqual({})
})

it('una pagina riportata alla vista generale torna a seguirla', () => {
  const views = withView({ default: 'table' }, 'locks', 'cards')
  expect(viewOf(views, 'locks')).toBe('cards')
  expect(viewOf(views, 'assets')).toBe('table')
  expect(withView(views, 'locks', 'table')).toEqual({ default: 'table' })
})

it('lascia in fondo i valori mancanti in entrambe le direzioni', () => {
  const values = [3, undefined, 0, 12]
  const sorted = (desc: boolean) => values.map((v) => ({ v })).sort((a, b) => compareFields(a.v, b.v, desc))
  expect(sorted(false).map((x) => x.v)).toEqual([0, 3, 12, undefined])
  expect(sorted(true).map((x) => x.v)).toEqual([12, 3, 0, undefined])
})

it('trova il tasso in vigore dopo sostituzioni, scadenze e pause', () => {
  const rate = { account: 'a', tax: 26, basis: 365 as const, interval: 3 }
  const rates: Rate[] = [
    { ...rate, id: 'c', start: '2026-06-01', rate: 3 },
    { ...rate, id: 'a', start: '2026-01-01', rate: 1 },
    { ...rate, id: 'b', start: '2026-03-01', end: '2026-04-30', rate: 2 },
  ]
  const at = (day: string) => termAt(rates, day)?.id
  expect(at('2025-12-31')).toBeUndefined()
  expect(at('2026-02-28')).toBe('a')
  expect(at('2026-04-30')).toBe('b')
  expect(at('2026-05-15')).toBeUndefined()
  expect(at('2026-06-01')).toBe('c')
})
