import { test, expect } from '@playwright/test'
import { today } from '../src/model'
test('calendar, simulation and CSV import changes stay inside demo', async ({ page }) => {
  await page.goto('/')
  const initial = await (await page.request.get('/api')).json()
  await page.getByText('Esplora la demo').click()
  const visit = (id: string) => page.locator('[data-page=' + id + ']').click()
  await visit('calendar')
  await page.getByLabel(today().slice(0, 7) + '-15').click()
  await expect(page.getByText('Addebito Visa Platinum')).toBeVisible()
  await page.locator('summary').first().click()
  await expect(page.getByText(/Trenitalia/)).toBeVisible()
  await visit('forecast')
  await page.getByLabel('Importo (€)').fill('250,50')
  await expect(page.getByText(/saldo finale simulato/)).toBeVisible()
  await visit('settings')
  const date = today().split('-').reverse().join('/')
  await page
    .getByLabel('File CSV')
    .setInputFiles({
      name: 'banca.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Data;Descrizione;Importo\n' + date + ';Prova;-15,21\n' + date + ';Prova;-15,21'),
    })
  await expect(page.getByText('Possibile duplicato')).toBeVisible()
  await page.getByRole('button', { name: 'Importa 1 movimenti' }).click()
  await expect(page.getByText('Importati 1 movimenti.')).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await page.getByText('Annulla importazione').click()
  await expect(page.getByText('Annulla importazione')).toHaveCount(0)
  await page.getByText('Esci dalla demo').click()
  expect(await (await page.request.get('/api')).json()).toEqual(initial)
})
