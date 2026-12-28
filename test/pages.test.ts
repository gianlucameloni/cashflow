import { describe, expect, it } from 'vitest'
import { findPages, pages } from '../src/pages'

const ids = (query: string) => findPages(query).map((f) => f.page.id)

describe('ricerca delle pagine', () => {
  it.each([
    ['importa', 'settings'],
    ['csv', 'settings'],
    ['estratto conto', 'settings'],
    ['esporta', 'settings'],
    ['ripristina backup', 'settings'],
    ['demo', 'settings'],
    ['cestino', 'maintenance'],
    ['annulla', 'maintenance'],
    ['aggiornamento', 'maintenance'],
    ['bollo', 'rates'],
    ['tasse', 'rates'],
    ['commissioni', 'rates'],
    ['canone', 'rates'],
    ['bollo titoli', 'portfolios'],
    ['aliquota', 'instruments'],
    ['prezzi', 'quotes'],
    ['pac', 'plans'],
    ['giroconto', 'moves'],
    ['bonifico', 'moves'],
    ['etichette', 'moves'],
    ['nuovo conto', 'accounts'],
    ['rettifica saldo', 'accounts'],
    ['conto predefinito', 'booking'],
    ['chiudi mese', 'periods'],
    ['chiusura', 'periods'],
    ['avvisi', 'notifications'],
    ['scadenze', 'maturities'],
    ['mutuo', 'assets'],
    ['liquidita investibile', 'capacity'],
  ])('%s trova %s', (query, id) => expect(ids(query)).toContain(id))

  it('mette prima i titoli e ignora la vocale finale', () => {
    expect(ids('tasso')[0]).toBe('rates')
    expect(ids('interessi')[0]).toBe('interest')
    expect(ids('budget')[0]).toBe('budget')
  })
  it('il nome del gruppo elenca le impostazioni', () => {
    expect(ids('impostazioni').sort()).toEqual(
      ['baseline', 'booking', 'categories', 'maintenance', 'periods', 'settings'].sort(),
    )
  })
  it('mostra perché una pagina è stata trovata', () => {
    expect(findPages('importa').find((f) => f.page.id === 'settings')!.hint).toContain(
      'Importa estratto conto CSV',
    )
    expect(findPages('patrimonio netto')[0].hint).toBe('Patrimonio')
  })
  it('non trova nulla senza corrispondenze o con sole particelle', () => {
    expect(ids('zzz')).toEqual([])
    expect(ids('')).toEqual([])
    expect(pages.length).toBe(40)
  })
})
