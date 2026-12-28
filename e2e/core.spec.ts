import { test, expect } from '@playwright/test'
import { open as openPage } from './archive'
import { today } from '../src/model'
import { sectionOf } from '../src/pages'
test('calendar, simulation and CSV import changes stay inside demo', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('CashFlow')
  const initial = await (await page.request.get('/api')).json()
  await page.getByText('Esplora la demo').click()
  const visit = (id: string) => openPage(page, id)
  await visit('calendar')
  await expect(page).toHaveTitle('CashFlow')
  await page.getByLabel(today().slice(0, 7) + '-15').click()
  await expect(page.getByText('Addebito Visa Platinum')).toBeVisible()
  await page.locator('summary').first().click()
  await expect(page.getByText(/Trenitalia/)).toBeVisible()
  await visit('forecast')
  await page.getByLabel('Importo (€)').fill('250,50')
  await expect(page.getByText(/saldo finale simulato/)).toBeVisible()
  await visit('import')
  const date = today().split('-').reverse().join('/')
  await page.getByLabel('File CSV').setInputFiles({
    name: 'banca.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Data;Descrizione;Importo\n' + date + ';Prova;-15,21\n' + date + ';Prova;-15,21'),
  })
  await expect(page.getByText('Possibile duplicato')).toBeVisible()
  await page.getByRole('button', { name: 'Importa 1 movimento' }).click()
  await expect(page.getByText('Importato 1 movimento.')).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await page.getByText('Elimina 1 movimento aggiunto').click()
  await expect(page.getByText('Elimina 1 movimento aggiunto')).toHaveCount(0)
  await page.getByText('Esci dalla demo').click()
  expect(await (await page.request.get('/api')).json()).toEqual(initial)
})

test('archivio vuoto, requisiti visibili e backup disponibile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#import')
  await expect(page.getByLabel('Strumento')).toBeDisabled()
  await expect(page.getByLabel('File CSV')).toBeDisabled()
  await expect(page.getByText(/Per importare un CSV/)).toBeVisible()
  await page.evaluate(() => (location.hash = 'settings'))
  await expect(page.getByRole('button', { name: 'Backup JSON', exact: true })).toBeEnabled()
  await expect(page.getByLabel('Ripristina backup JSON')).toBeEnabled()
  await page.goBack()
  await page.getByRole('button', { name: 'Vai ai conti' }).click()
  await expect(page.getByText('Nuovo conto', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const id of [
    'calendar',
    'forecast',
    'moves',
    'recurring',
    'reports',
    'merchants',
    'returns',
    'interest',
    'maturities',
    'import',
    'settings',
  ]) {
    await openPage(page, id)
    const { pages } = sectionOf(id)!
    await expect(page.locator('[data-page=' + pages[0].id + ']')).toHaveAttribute('aria-current', 'page')
    if (pages.length > 1)
      await expect(page.locator('#tab-' + id)).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('select:enabled:not(:has(option:nth-of-type(2)))')).toHaveCount(0)
    if (id === 'forecast') {
      await expect(page.getByLabel('Importo (€)')).toBeDisabled()
      await expect(page.getByText(/Aggiungi un conto per vedere le previsioni/)).toBeVisible()
    }
  }
})
