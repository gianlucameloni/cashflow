import { test, expect } from '@playwright/test'
import { open as openPage } from './archive'
import { today } from '../src/model'
import { blank } from '../src/data'
import { schema, validate } from '../src/schema'
import { project } from '../src/yields'

test('riconcilia un accredito importato senza duplicarlo e registra la ritenuta', async ({ page }) => {
  const data = blank()
  const start = '2024-01-01'
  data.accounts = [{ id: 'bank', name: 'Risparmio', start, value: 3650000, bank: 'Conto demo' }]
  data.rates = [
    { id: 'offer', account: 'bank', start, end: '2024-01-31', rate: 1, tax: 26, basis: 365, interval: 1 },
    { id: 'today', account: 'bank', start: today(), rate: 2, tax: 26, basis: 365, interval: 3, max: 1000000 },
  ]
  data.moves = [
    {
      id: 'receipt',
      account: 'bank',
      batch: 'csv',
      category: 'Interessi',
      name: 'Accredito importato',
      value: 3100,
      start: '2024-01-31',
      kind: 'income',
    },
  ]
  data.locks = [
    {
      id: 'lock',
      account: 'bank',
      name: 'Deposito prova',
      value: 100000,
      start: '2024-02-01',
      end: '2024-05-01',
      interval: 0,
      rate: 2,
      basis: 365,
      tax: 26,
      notice: 0,
      release: 'none',
      paid: 'keep',
      pending: 'keep',
    },
  ]
  const archive = { version: 0, data }
  await page.route('**/api', async (route) => {
    if (route.request().method() === 'PUT') {
      const next = schema.parse(route.request().postDataJSON().data)
      validate(next)
      archive.data = next
      archive.version++
    }
    await route.fulfill({ json: archive })
  })
  await page.goto('/#interest')
  await page.getByLabel('Anno di scadenza').selectOption('2024')
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Abbina liquidazione…', exact: true }).first().click()
  const select = dialog.getByLabel('Movimento da collegare')
  await select.selectOption('receipt')
  await dialog.getByRole('button', { name: 'Collega movimento' }).click()
  await expect(dialog).toBeHidden()
  expect(archive.data.moves).toHaveLength(1)
  expect(project(archive.data, '2024-01-31').events[0].matched).toBe('receipt')
  await page.getByRole('button', { name: 'Abbina liquidazione…', exact: true }).first().click()
  await dialog.getByLabel('Addebito effettivo').fill('8,05')
  await dialog.getByRole('button', { name: 'Registra liquidazione' }).click()
  await expect(dialog).toBeHidden()
  expect(archive.data.moves[1].value).toBe(-805)
  expect(project(archive.data, '2024-01-31').days.at(-1)?.balance).toBe(3652295)
  await page.getByRole('combobox', { name: 'Stato', exact: true }).selectOption('difference')
  await expect(page.locator('.cf-yield-line')).toHaveCount(1)
  await page.getByRole('button', { name: 'Dettaglio', exact: true }).click()
  await dialog.getByRole('button', { name: 'Scollega movimento' }).click()
  await expect(dialog).toBeHidden()
  expect(archive.data.moves[1].yieldKey).toBeUndefined()
  expect(archive.data.moves).toHaveLength(2)
  await openPage(page, 'maturities')
  await page.getByLabel('Anno di scadenza').selectOption('2024')
  await expect(page.getByText('Capitale libero', { exact: true })).toBeVisible()
  const released = project(archive.data, '2024-05-01', true).days
  expect(released.at(-2)?.locked).toBe(100000)
  expect(released.at(-1)?.locked).toBe(0)
  expect(released.at(-2)?.balance).toBe(released.at(-1)?.balance)
  await openPage(page, 'returns')
  await expect(page.getByText(/supera il massimale/)).toBeVisible()
  await expect(page.getByText(/Liquidazioni da verificare/)).toBeVisible()
  await page.getByLabel('Anno del grafico').selectOption('2024')
  const charts = page.getByRole('combobox', { name: 'Grafico', exact: true })
  for (const chart of [
    'Lordo e netto',
    'Interessi per banca',
    'Scadenze dei vincoli',
    'Giacenza media',
    'Tassi nel tempo',
  ]) {
    await charts.selectOption({ label: chart })
    await expect(page.locator('.cf-yields canvas')).toBeVisible()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Cambia tema').click()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
