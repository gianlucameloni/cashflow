import { test, expect } from '@playwright/test'
import { open as openPage } from './archive'

test('mobile simulation compares two offers and splits capital without modifying the ledger', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByText('Esplora la demo').click()
  const original = await (await page.request.get('/api')).json()
  await page.getByRole('button', { name: 'Altro', exact: true }).click()
  await openPage(page, 'simulator')
  await page.getByLabel('Scenario').selectOption({ label: 'Personalizzato' })
  await page.getByLabel('Entrate incerte').fill('40')
  await page.getByLabel('Capitale da simulare').fill('999999999')
  await expect(page.getByText(/mancherebbero/)).toBeVisible()
  await page.getByLabel('Capitale da simulare').fill('1200,00')
  await page.getByRole('button', { name: 'Confronto offerte' }).click()
  await expect(page.getByText('Netto alla scadenza')).toHaveCount(2)
  await page.getByLabel('Tasso annuo lordo').first().fill('3.5')
  await page.getByRole('button', { name: 'Scadenze progressive' }).click()
  await expect(page.locator('.sim-tranche')).toHaveCount(3)
  await expect(page.locator('.sim-tranche').last()).toContainText(/1\.?200,00/)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  expect(await (await page.request.get('/api')).json()).toEqual(original)
})
