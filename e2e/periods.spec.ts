import { test, expect } from '@playwright/test'
import { blank } from '../src/data'
import { checkClosingUpdate } from '../src/closing'
import { schema } from '../src/schema'
test('consolidamento, anteprima di una rettifica bloccata e riapertura esplicita', async ({ page }) => {
  const archive = { version: 0, data: blank() }
  archive.data.accounts = [{ id: 'bank', name: 'Riserva', value: 100000, start: '2024-01-01' }]
  await page.route('**/api', async (route) => {
    if (route.request().method() === 'PUT') {
      const { data, version, reopenFrom } = route.request().postDataJSON()
      expect(version).toBe(archive.version)
      const next = schema.parse(data)
      checkClosingUpdate(archive.data, next, reopenFrom)
      archive.version++
      archive.data = next
    }
    await route.fulfill({ json: archive })
  })
  await page.goto('/#periods')
  const dialog = page.getByRole('dialog')
  await page.getByLabel('Mese da consolidare').fill('2024-02')
  await page.getByText('Consolida mese', { exact: true }).click()
  await dialog.getByText('Conferma e consolida').click()
  await expect(page.getByText('Consolidato fino a febbraio 2024')).toBeVisible()
  expect(archive.data.closings?.[0].net).toBe(100000)
  const accounts = page.locator('[data-page=accounts]')
  await accounts.click()
  await page.getByLabel('Modifica Riserva').click()
  await dialog.getByLabel('Saldo iniziale (€)').fill('850')
  await dialog.getByText('Salva conto').click()
  await expect(page.getByText('Periodo consolidato', { exact: true })).toBeVisible()
  await expect(
    page
      .locator('.closing-totals')
      .getByText(/→ 850,00/)
      .first(),
  ).toBeVisible()
  await page.getByText('Torna alla modifica').click()
  await dialog.getByLabel('Chiudi', { exact: true }).click()
  expect(archive.version).toBe(1)
  await page.locator('[data-page=periods]').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('summary').click()
  await page.getByText('Riapri da febbraio 2024').click()
  await dialog.getByText('Conferma riapertura').click()
  await expect(page.getByText('Prima chiusura mensile')).toBeVisible()
  expect(archive.data.closings).toEqual([])
  expect(archive.data.accounts[0].value).toEqual(100000)
})
