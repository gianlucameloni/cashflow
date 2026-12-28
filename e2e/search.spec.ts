import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'

const date = '2026-08-15'
function sample() {
  const d = blank()
  const start = '2025-01-01'
  d.accounts = [
    { id: 'a', name: 'Corrente', start, value: 500000 },
    { id: 'b', name: 'Riserva', start, value: 0 },
  ]
  const move = { account: 'a', category: 'Trasporti' }
  d.moves = [
    { ...move, id: 'old', name: 'Cambio gomme', start: '2025-11-12', value: -42000 },
    { ...move, id: 'new', name: 'Gomme invernali', start: '2026-02-03', value: -30000, tags: ['auto'] },
    { ...move, id: 'back', name: 'Reso gomme', kind: 'refund', start: '2026-02-10', value: 5000 },
    { ...move, id: 'g', name: 'Fondo gomme', kind: 'transfer', to: 'b', start: '2026-03-01', value: -9000 },
    { ...move, id: 'food', name: 'Mercato', start: '2026-08-04', value: -2000, category: 'Alimentari' },
    { ...move, id: 'plan', name: 'Gomme estive', start: '2026-10-01', value: -10000, status: 'planned' },
  ]
  return d
}

test('una ricerca vuota nel mese si estende allo storico con il totale', async ({ page, archive }) => {
  await archive.write(sample())
  await visit(page, archive, 'moves', date)
  const rows = page.locator('.fin-ledger .fin-name strong')
  await expect(rows).toHaveText(['Mercato'])
  await expect(page.locator('.fin-totals')).toHaveCount(0)
  await page.getByLabel('Cerca movimenti').fill('gomme')
  await expect(rows).toHaveCount(0)
  await page.getByRole('button', { name: 'Cerca in tutto lo storico' }).click()
  await expect(rows).toHaveText(['Fondo gomme', 'Reso gomme', 'Gomme invernali', 'Cambio gomme'])
  const totals = page.locator('.fin-totals')
  await expect(totals).toContainText('Uscite -670,00 €')
  await expect(totals).toContainText('Entrate 0,00 €')
  await expect(totals).toContainText('Netto -670,00 €')
  await page.getByLabel('Periodo').selectOption('year')
  await expect(rows).toHaveCount(3)
  await expect(totals).toContainText('Uscite -250,00 €')
  // Una data esplicita sostituisce il periodo e conserva l’altro estremo.
  await page.getByText('Filtri', { exact: true }).click()
  await page.getByLabel('Dal').fill('2026-02-05')
  await expect(rows).toHaveText(['Fondo gomme', 'Reso gomme'])
  await expect(page.getByLabel('Al', { exact: true })).toHaveValue(date)
  await page.getByLabel('Nascondi importi').click()
  await expect(totals.locator('.amount').first()).toHaveCSS('filter', 'blur(7px)')
  expect((await archive.read()).version).toBe(1)
})

test('un filtro salvato resta relativo, sopravvive alla ricarica e segnala un conto rimosso', async ({
  page,
  archive,
}) => {
  const data = sample()
  await archive.write(data)
  await visit(page, archive, 'moves', date)
  const rows = page.locator('.fin-ledger .fin-name strong')
  await page.getByLabel('Periodo').selectOption('year')
  await page.getByLabel('Cerca movimenti').fill('auto')
  await expect(rows).toHaveText(['Gomme invernali'])
  await page.getByRole('button', { name: 'Salva filtro' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('da inizio anno')
  await dialog.getByLabel('Nome').fill('Auto, anno in corso')
  await dialog.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(dialog).toBeHidden()
  const saved = await archive.read()
  expect(saved.data.ledgerFilters).toEqual([
    { name: 'Auto, anno in corso', filters: { q: 'auto', period: 'year' } },
  ])
  expect(saved.data.moves).toEqual(data.moves)
  await page.clock.setFixedTime(new Date('2027-01-20T12:00:00Z'))
  await page.reload()
  const choice = page.getByLabel('Filtri salvati')
  await choice.selectOption('Auto, anno in corso')
  await expect(rows).toHaveCount(0)
  await page.getByLabel('Periodo').selectOption('all')
  await expect(rows).toHaveText(['Gomme invernali'])
  await expect(choice).toHaveValue('')
  await archive.write({
    ...saved.data,
    ledgerFilters: [{ name: 'Vecchio conto', filters: { source: 'sparito', period: 'all' } }],
  })
  await page.reload()
  await choice.selectOption('Vecchio conto')
  await expect(page.getByText(/non esiste più/)).toBeVisible()
  await expect(rows).toHaveCount(6)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Elimina filtro Vecchio conto' }).click()
  await expect(choice).toHaveCount(0)
  expect((await archive.read()).data.moves).toHaveLength(6)
})

test.describe('telefono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('periodo, totali e filtri senza scorrimento orizzontale', async ({ page, archive }) => {
    await archive.write(sample())
    await visit(page, archive, 'moves', date)
    await page.getByLabel('Periodo').selectOption('all')
    await page.getByLabel('Cerca movimenti').fill('gomme')
    await expect(page.locator('.fin-totals')).toBeVisible()
    for (const size of ['100%', '200%']) {
      await page.evaluate((s) => (document.documentElement.style.fontSize = s), size)
      expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  })
})
