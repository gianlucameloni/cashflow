import { describe, expect, it } from 'vitest'
import { findPages, pages } from '../src/pages'

const ids = (query: string) => findPages(query).map((f) => f.page.id)

describe('ricerca delle pagine', () => {
  it.each([
    ['importa', 'import'],
    ['csv', 'import'],
    ['estratto conto', 'import'],
    ['esporta', 'settings'],
    ['ripristina backup', 'settings'],
    ['demo', 'settings'],
    ['cestino', 'maintenance'],
    ['annulla', 'maintenance'],
    ['aggiornamento', 'maintenance'],
    ['bollo', 'rates'],
    ['bollo', 'cards'],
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
    ['tabella', 'display'],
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
  it('il nome della sezione elenca le impostazioni', () => {
    expect(ids('impostazioni').sort()).toEqual(
      ['baseline', 'booking', 'categories', 'display', 'maintenance', 'periods', 'settings'].sort(),
    )
  })
  it('il nome di un gruppo non allarga i risultati', () => {
    expect(ids('patrimonio')).not.toContain('trades')
  })
  it('mostra perché una pagina è stata trovata', () => {
    expect(findPages('demo')[0].hint).toBe('Impostazioni · Esplora la demo')
    expect(findPages('importa')[0].page.id).toBe('import')
    expect(findPages('patrimonio netto')[0].hint).toBe('Patrimonio')
  })
  it('non trova nulla senza corrispondenze o con sole particelle', () => {
    expect(ids('zzz')).toEqual([])
    expect(ids('')).toEqual([])
    expect(pages.length).toBe(42)
  })
})
