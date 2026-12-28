import { blank } from '../src/data'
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

test('il conto di regolamento resta fuori dal totale dei titoli anche con un broker condiviso', async ({
  page,
}) => {
  const date = today()
  const data = demo(date.slice(0, 7))
  const inv = data.invest!
  data.accounts = [
    { id: 'bank', name: 'Corrente', start: date, value: 2000000 },
    { id: 'broker', name: 'Broker', start: date, value: 50000, kind: 'broker' },
  ]
  inv.trades = [{ ...inv.trades[0], date, kind: 'opening', quantity: 50, price: 100, fees: 0, tax: 0 }]
  inv.plans = []
  inv.quotes = []
  inv.portfolios.push(
    { id: 'b1', name: 'Uno', account: 'broker' },
    { id: 'b2', name: 'Due', account: 'broker' },
  )
  await page.route('**/api', (route) =>
    route.fulfill({ json: { version: 0, data: { ...blank(), accounts: data.accounts, invest: inv } } }),
  )
  await page.goto('/#investments')
  const total = page.locator('.fin-between').filter({ hasText: 'Totale portafogli' })
  await expect(total).toContainText(/5[.]?500,00/)
  await page.getByLabel('Portafoglio', { exact: true }).selectOption(inv.portfolios[0].id)
  await expect(total).toContainText(/5[.]?000,00/)
  await expect(page.getByText('Conto di regolamento · Corrente', { exact: false })).toBeVisible()
  await page.getByLabel('Portafoglio', { exact: true }).selectOption('b1')
  await expect(total).toContainText('500,00')
  await page.goto('/#wealth')
  const securities = page.locator('section').filter({ hasText: 'Titoli inclusi nelle attività' })
  await expect(securities).toContainText(inv.portfolios[0].name)
  await expect(securities).toContainText('Al costo')
  await expect(securities.locator('strong.amount')).toHaveText(/5[.]?000,00/)
  await expect(page.locator('.cf-metric').filter({ hasText: 'Patrimonio netto' })).toContainText('25.500,00')
  await expect(
    page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Conti e carte' }) })
      .locator('strong.amount'),
  ).toHaveText(/20.500,00/)
})

test('posizioni con fonte lunga, prezzi e risultati allineati anche con quotazioni da verificare', async ({
  page,
}) => {
  const date = '2026-12-27'
  const data = demo('2026-12')
  const inv = data.invest!
  const source = 'EODHD · TEST.AS · Amsterdam (XAMS)'
  inv.trades = [{ ...inv.trades[0], date: '2026-12-01', quantity: 125, price: 82.5 }]
  inv.quotes = [{ instrument: inv.trades[0].instrument, date: '2026-12-10', source, price: 103.75 }]
  await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'))
  await page.route('**/api', (route) => route.fulfill({ json: { version: 0, data } }))
  await page.goto('/#investments')
  const row = page.locator('.inv-position').first()
  await expect(row).toContainText('10/12/2026 · ' + source + ' · Prezzo da verificare')
  const numbers = row.locator('b.amount')
  await expect(numbers).toHaveCount(4)
  await expect(numbers.nth(1)).toContainText('103,75')
  await expect(numbers.nth(2)).toContainText('12.968,75')
  await expect(numbers.nth(3)).toContainText('+2.656,25')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440, 1010, 390, 360]) {
    await page.setViewportSize({ width, height: 900 })
    const [cost, price, value, result] = await numbers.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    )
    expect(cost).toBe(price)
    expect(value).toBe(result)
    if (width > 900) expect(value).toBe(cost)
    expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
