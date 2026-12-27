import { test, expect } from '@playwright/test'
import { blank } from '../src/data'
import { schema, validate } from '../src/schema'
import { today } from '../src/ledger'

test('Directa da smartphone, SWDA iniziale, anteprima CSV e conferma della rata', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const archive = {
    version: 0,
    data: schema.parse({
      ...blank(),
      accounts: [{ id: 'cash', name: 'Liquidità broker', value: 100000, start: '2020-01-01' }],
    }),
  }
  await page.route('**/api', async (route) => {
    const req = route.request()
    if (req.method() === 'PUT') {
      const data = schema.parse(req.postDataJSON().data)
      validate(data)
      archive.version++
      archive.data = data
    }
    await route.fulfill({ json: archive })
  })
  const dialog = page.getByRole('dialog')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const save = async () => {
    await dialog.getByRole('button', { name: 'Salva', exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  await page.goto('/#trades')
  await click('Nuovo portafoglio')
  await expect(dialog.getByLabel('Conto di regolamento')).toHaveValue('cash')
  await save()
  await click('Nuovo strumento')
  const listing = { symbol: 'IWDA.AS', quoteMarket: 'XAMS' }
  let requests = 0
  await page.route('**/api/quotes/discover', async (route) => {
    const params = route.request().postDataJSON()
    expect(params).toEqual({
      isin: 'IE00B4L5Y983',
      market: 'XMIL',
      ticker: 'SWDA',
      provider: 'eodhd',
      listing: requests ? listing : undefined,
    })
    requests++
    await route.fulfill({
      json: {
        calls: 1,
        daily: 20,
        remaining: 20 - requests,
        ...(params.listing ? { price: 105.321, date: '2026-03-19' } : { listings: [listing] }),
      },
    })
  })
  await dialog.getByLabel('Fonte quotazioni').selectOption('eodhd')
  const submit = dialog.getByRole('button', { name: 'Salva', exact: true })
  await expect(submit).toBeDisabled()
  await click('Guida · Mercato di quotazione')
  await expect(dialog.getByRole('tooltip')).toContainText('Amsterdam')
  await page.keyboard.press('Escape')
  await click('Cerca quotazioni disponibili')
  await expect(dialog.getByLabel('Sede di quotazione')).toHaveValue('')
  await dialog.getByLabel('Sede di quotazione').selectOption({ label: 'IWDA.AS · Amsterdam (XAMS)' })
  await expect(dialog.getByText(/diversa dal mercato/)).toBeVisible()
  await expect(submit).toBeDisabled()
  await click('Testa quotazione')
  await expect(dialog.getByRole('status')).toContainText('105,321 €')
  await expect(submit).toBeEnabled()
  await save()
  expect(requests).toBe(2)
  expect(archive.data.invest?.instruments[0]).toMatchObject({ ticker: 'SWDA', market: 'XMIL', ...listing })
  expect(archive.data.invest?.quotes).toHaveLength(0)
  await click('Nuova operazione')
  await dialog.getByLabel('Tipo di operazione').selectOption('opening')
  await dialog.getByLabel('Data', { exact: true }).fill('2020-01-01')
  await dialog.getByLabel('Quantità').fill('12,5')
  await dialog.getByLabel('Prezzo medio di carico').fill('81,42')
  await save()
  await click('Importa CSV')
  await dialog.getByLabel('File CSV').setInputFiles({
    name: 'broker.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Data;ISIN;Operazione;Quantità;Prezzo;Commissioni\n' +
        '27/02/2024;IE00B4L5Y983;Acquisto;2;90,47;1,5\n'.repeat(2),
    ),
  })
  await expect(dialog.getByText('Possibile duplicato')).toBeVisible()
  await click('Importa 1 operazione')
  await expect(dialog).toBeHidden()
  expect(archive.data.invest?.trades).toHaveLength(2)
  expect(archive.data.invest?.trades[1]).toMatchObject({ kind: 'buy', fees: 150, price: 90.47 })
  await page.goto('/?view=plans#plans')
  await click('Nuovo PAC')
  await dialog.getByLabel('Investimento mensile').fill('250')
  await save()
  await click('Conferma rata')
  await dialog.getByLabel('Quantità').fill('2')
  await dialog.getByLabel('Prezzo unitario').fill('120')
  await save()
  expect(archive.data.invest?.trades[2]).toMatchObject({
    due: today(),
    price: 120,
    plan: archive.data.invest?.plans[0].id,
  })
  await expect(page.getByRole('button', { name: 'Conferma rata' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('testa la chiusura senza salvare, mostra costo e riusa i dati recenti', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const data = blank()
  let attempts = 0
  let writes = 0
  const option = { id: 'fund', symbol: 'SWDA.MI', market: 'XMIL', provider: 'eodhd', reserve: 2, daily: 20 }
  const options = () => [
    { ...option, remaining: attempts ? 18 : 20, calls: attempts ? 0 : 2, cached: attempts > 0 },
  ]
  await page.route('**/api', (route) => {
    if (route.request().method() === 'PUT') writes++
    return route.fulfill({ json: { version: 7, data } })
  })
  await page.route('**/api/quotes', (route) => route.fulfill({ json: { messages: [], options: options() } }))
  await page.route('**/api/quotes/test', async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      version: 7,
      instrument: 'fund',
      cachedOnly: attempts > 0,
    })
    attempts++
    await route.fulfill({
      json: {
        options: options(),
        result: { date: '2026-03-19', price: 105.321, calls: attempts === 1 ? 2 : 0 },
      },
    })
  })
  await page.goto('/#quotes')
  const button = page.getByRole('button', { name: 'Testa quotazione' })
  await expect(page.getByText(/Al massimo 2 chiamate/)).toBeVisible()
  await button.click()
  await expect(page.getByText(/Chiusura del 19\/03\/2026/)).toContainText('105,321 €')
  await expect(page.getByText(/18 di 20 chiamate/)).toBeVisible()
  await expect(page.getByText(/Prossimo test gratuito/)).toBeVisible()
  await button.click()
  await expect(page.getByText('Nessuna nuova chiamata')).toBeVisible()
  expect(attempts).toBe(2)
  expect(writes).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('una verifica fallita o una modifica richiede un nuovo test, la fonte manuale resta disponibile', async ({
  page,
}) => {
  await page.route('**/api', (route) => route.fulfill({ json: { version: 0, data: blank() } }))
  let attempt = 0
  await page.route('**/api/quotes/discover', (route) => {
    const params = route.request().postDataJSON()
    const result = !params.listing
      ? { listings: [{ symbol: 'IWDA', quoteMarket: 'XAMS' }] }
      : ++attempt === 1
        ? { error: 'Accesso negato. Verifica chiave e piano.' }
        : { price: 85, date: '2026-03-19' }
    return route.fulfill({ json: { ...result, calls: 1, daily: 800, remaining: 799 - attempt } })
  })
  await page.goto('/#instruments')
  await page.getByRole('button', { name: 'Nuovo strumento' }).click()
  const dialog = page.getByRole('dialog')
  const submit = dialog.getByRole('button', { name: 'Salva', exact: true })
  const provider = dialog.getByLabel('Fonte quotazioni')
  await provider.selectOption('twelve')
  await dialog.getByText('Cerca quotazioni disponibili').click()
  await dialog.getByLabel('Sede di quotazione').selectOption({ index: 1 })
  await dialog.getByText('Testa quotazione').click()
  await expect(dialog.getByRole('alert')).toContainText('Accesso negato')
  await expect(submit).toBeDisabled()
  await dialog.getByText('Testa quotazione').click()
  await expect(submit).toBeEnabled()
  await dialog.getByLabel('Ticker').fill('NEW')
  await expect(submit).toBeDisabled()
  await expect(dialog.getByLabel('Sede di quotazione')).toHaveCount(0)
  await provider.selectOption('manual')
  await expect(submit).toBeEnabled()
})
