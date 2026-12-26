import { test, expect } from '@playwright/test'
import { blank } from '../src/data'
import { today } from '../src/model'
import { offsetDays } from '../src/analytics'

test('il centro notifiche segnala una soglia e rimanda alla carta da smartphone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const data = blank()
  const start = offsetDays(today(), -31)
  data.accounts = [
    {
      id: 'bank',
      name: 'Conto principale per la liquidità familiare e le spese ricorrenti',
      start,
      value: 100000,
      min: 99000,
    },
  ]
  data.cards = [
    {
      id: 'visa',
      name: 'Visa',
      account: 'bank',
      start,
      limit: 100000,
      close: 29,
      pay: 1,
      openingDebt: 9000,
      openingDue: offsetDays(today(), 2),
    },
  ]
  await page.route('**/api', (route) => route.fulfill({ json: { data, version: 0 } }))
  await page.route('**/api/notifications', (route) =>
    route.fulfill({ json: { enabled: false, amounts: false, channels: [] } }),
  )
  await page.goto('/#notifications')
  await expect(page.getByText('Avvisi attivi · 2')).toBeVisible()
  await expect(page.getByText(/Invio disattivato/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Liquidità sotto soglia/ })).toContainText('910,00')
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.getByLabel('Tipo di avviso').selectOption('card')
  await expect(page.getByRole('button', { name: /Liquidità sotto soglia/ })).toHaveCount(0)
  await page.getByRole('button', { name: /Addebito carta/ }).click()
  await expect(page).toHaveURL(/#cards$/)
})
