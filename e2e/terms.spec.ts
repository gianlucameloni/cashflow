import { test, expect } from '@playwright/test'
import { today } from '../src/model'
import { offsetDays } from '../src/analytics'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByText('Esplora la demo').click()
})

test('salva scaglioni e bollo e conserva il tasso storico', async ({ page }) => {
  await page.locator('[data-page=rates]').click()
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Nuovo tasso' }).click()
  await dialog.getByLabel('Tasso annuo lordo').fill('3.25')
  await dialog.getByText('Soglie e scaglioni').click()
  await dialog.getByRole('button', { name: 'Aggiungi scaglione' }).click()
  await dialog.getByLabel('Da (€)', { exact: true }).fill('12000')
  await dialog.getByLabel('Tasso (%)', { exact: true }).fill('1.5')
  await dialog.getByRole('button', { name: 'Salva tasso' }).click()
  await expect(dialog).toHaveCount(0)
  const bank = page.locator('section').filter({ hasText: 'Conto principale' })
  await expect(bank).toContainText('3,25%')
  await expect(bank).toContainText('2,5%')
  await bank.getByText('Scaglioni progressivi').click()
  await expect(bank).toContainText('1,5%')
  await bank.getByRole('button', { name: 'Profilo di bollo' }).click()
  await dialog.getByLabel('Commissioni per periodo').fill('1.23')
  await dialog.getByRole('button', { name: 'Salva profilo' }).click()
  await expect(bank).toContainText('1,23')
})

test('crea un vincolo e simula uno svincolo parziale con preavviso e residuo minimo da smartphone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Altro', exact: true }).click()
  await page.locator('[data-page=locks]').click()
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Nuovo vincolo' }).click()
  await dialog.getByLabel('Nome del vincolo').fill('Prova deposito')
  await dialog.getByLabel('Capitale (€)', { exact: true }).fill('1000')
  await dialog.getByLabel('Tasso annuo lordo').fill('3.5')
  await dialog.getByText('Svincolo anticipato', { exact: true }).click()
  await dialog.getByLabel('Modalità').selectOption('partial')
  await dialog.getByLabel('Preavviso in giorni').fill('7')
  await dialog.getByLabel('Residuo minimo').fill('200')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await dialog.getByRole('button', { name: 'Salva vincolo' }).click()
  const lock = page.locator('section').filter({ hasText: 'Prova deposito' })
  await lock.getByRole('button', { name: 'Simula svincolo' }).click()
  await dialog.getByLabel('Capitale da svincolare').fill('900')
  await expect(dialog.getByRole('alert')).toContainText('minimo')
  await dialog.getByLabel('Capitale da svincolare').fill('400')
  const available = offsetDays(today(), 7).split('-').reverse().join('/')
  await expect(dialog).toContainText(available)
  await expect(dialog.locator('canvas')).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Registra svincolo' }).click()
  await expect(lock).toContainText('400,00')
  await expect(lock).toContainText(available)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})

test('opzioni indipendenti per conto, con storico e destinazioni sempre accessibili', async ({ page }) => {
  const open = (id: string) => page.locator('[data-page=' + id + ']').click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const card = (name: string) =>
    page.locator('.fin-bank-grid > section').filter({ has: page.getByRole('heading', { name, exact: true }) })
  const dialog = page.getByRole('dialog')
  await open('accounts')
  const bank = card('Conto principale')
  const home = card('Spese di casa')
  const reserve = card('Fondo riserva')
  await expect(bank).toContainText('Remunerazione')
  await expect(bank).not.toContainText('Vincoli')
  await expect(reserve).toContainText('Vincoli')
  await expect(reserve).not.toContainText('Remunerazione')
  await expect(home).not.toContainText(/Remunerazione|Vincoli/)
  await home.locator('.fin-account-title button').press('Enter')
  await dialog.getByLabel('Remunerazione').check()
  await dialog.getByLabel('Vincoli').check()
  await button('Salva conto').click()
  await expect(home).toContainText('Remunerazione')
  await expect(home).toContainText('Vincoli')
  await open('locks')
  await button('Nuovo vincolo').click()
  await expect(dialog.getByRole('combobox', { name: 'Conto', exact: true }).locator('option')).toHaveText([
    'Spese di casa',
    'Fondo riserva',
  ])
  await expect(dialog.getByLabel('Destinazione del capitale').locator('option')).toContainText([
    'Conto principale',
  ])
  await page.keyboard.press('Escape')
  await open('accounts')
  await button('Modifica Conto principale').click()
  await dialog.getByLabel('Remunerazione').uncheck()
  await button('Salva conto').click()
  await expect(bank).not.toContainText('Remunerazione')
  await open('rates')
  const history = page.locator('section').filter({ hasText: 'Conto principale' })
  await expect(history).toContainText('2,5%')
  await expect(history.getByText('Profilo di bollo')).toBeVisible()
  await button('Nuovo tasso').click()
  await expect(dialog.getByRole('combobox', { name: 'Conto', exact: true }).locator('option')).toHaveText([
    'Spese di casa',
  ])
})
