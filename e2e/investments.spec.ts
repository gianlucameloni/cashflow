import { expect, test } from '@playwright/test'
import { demo } from '../src/demo'
import { today } from '../src/model'

test('panoramica ETF, movimenti collegati e aggiornamento isolato', async ({ page }) => {
  const date = today()
  const data = demo(date.slice(0, 7))
  const inv = data.invest!
  inv.trades.push({ ...inv.trades[0], id: 'buy1', date, quantity: 1, kind: 'buy', price: 100 })
  await page.route('**/api', (route) => route.fulfill({ json: { version: 0, data } }))
  await page.route('**/api/quotes', (route) => route.fulfill({ json: { messages: ['Prova locale'] } }))
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto('/#investments')
  await expect(page.getByText('SWDA · XMIL')).toBeVisible()
  await expect(page.getByText('20.552,25 €').first()).toBeVisible()
  await page
    .getByRole('button', { name: 'Quotazioni', exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(page.getByText('Prova locale')).toBeVisible()
  await page.goto('/#moves')
  await page.getByText('Acquisto · SWDA').click()
  await expect(page).toHaveURL(/#trades$/)
  await page.goto('/#performance')
  await expect(page.getByText('Rendimenti mensili')).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
