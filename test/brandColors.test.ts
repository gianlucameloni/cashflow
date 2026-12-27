import { expect, test } from 'vitest'
import { brands, foreground, rgb, searchBrands, suggestBrands } from '../src/brandColors'

test('ricerca per sigla, spazi e accenti', () => {
  expect(searchBrands('Banche', 'credit agricole').map((b) => b.name)).toEqual(['Crédit Agricole'])
  expect(searchBrands('Carte e pagamenti', 'AmEx')[0].name).toBe('American Express')
  expect(searchBrands('Broker', 'I.B.K.R.')[0].name).toBe('Interactive Brokers')
  expect(searchBrands('Carte e pagamenti', 'master card')[0].colors).toHaveLength(3)
  expect(rgb('#9FE870')).toBe('RGB 159, 232, 112')
})

test('suggerimenti distinti da nome e circuito senza corrispondenze parziali', () => {
  const hints = (values: string[]) => suggestBrands(values).map((b) => b.name)
  expect(hints(['Mediobanca Premier Credit', 'Visa'])).toEqual(['Mediobanca Premier', 'Visa'])
  expect(hints(['Conto Trading 212', 'Trading 212'])).toEqual(['Trading 212'])
  expect(hints(['Wise personale', 'TransferWise'])).toEqual(['Wise'])
  expect(hints(['Conto', ''])).toEqual([])
})

test('colori RGB validi e contrasto almeno 4,5:1 per ogni variante', () => {
  const all = Object.values(brands).flat()
  expect(new Set(all.map((b) => b.name)).size).toBe(all.length)
  for (const { colors } of all) {
    expect(colors.length).toBeGreaterThan(0)
    expect(new Set(colors).size).toBe(colors.length)
  }
  for (const hex of [
    ...all.flatMap((b) => b.colors),
    '#ffffff',
    '#ffff00',
    '#757575',
    '#767676',
    '#777777',
  ]) {
    expect(hex).toMatch(/^#[a-f0-9]{6}$/)
    const luminance = [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
      return sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
    const ratio = foreground(hex) === '#fff' ? 1.05 / (luminance + 0.05) : (luminance + 0.05) / 0.05
    expect(ratio, hex).toBeGreaterThanOrEqual(4.5)
  }
})
