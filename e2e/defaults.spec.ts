import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'

const date = '2026-08-15'
function sample() {
  const d = blank()
  const start = '2026-01-01'
  d.accounts = [
    { id: 'a', name: 'Corrente', start, value: 500000 },
    { id: 'b', name: 'Famiglia', start, value: 200000 },
    { id: 'c', name: 'Riserva', start, value: 0 },
  ]
  d.cards = [{ id: 'k', name: 'Carta', account: 'b', start, close: 31, pay: 15, limit: 100000 }]
  return d
}

test('un conto diventa predefinito dalla sua scheda e i nuovi movimenti lo propongono', async ({
  page,
  archive,
}) => {
  await archive.write(sample())
  await visit(page, archive, 'accounts', date)
  const dialog = page.getByRole('dialog')
  const card = (name: string) =>
    page.locator('.fin-bank-grid > section').filter({ has: page.getByRole('heading', { name, exact: true }) })
  const use = async (name: string, ...keys: string[]) => {
    await card(name).getByRole('button', { name: /redefinito/ }).click()
    for (const key of keys) await dialog.getByLabel(key).check()
    await dialog.getByRole('button', { name: 'Salva', exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  await use('Famiglia', 'Entrate', 'Giroconti in uscita')
  await expect(card('Famiglia')).toContainText('Predefinito per entrate e giroconti in uscita')
  // Un conto non può essere origine e destinazione dello stesso giroconto.
  await card('Riserva').getByRole('button', { name: 'Usa come predefinito' }).click()
  await dialog.getByLabel('Giroconti in uscita').check()
  await expect(dialog.getByText('ora Famiglia').first()).toBeVisible()
  await dialog.getByLabel('Giroconti in entrata').check()
  await expect(dialog.getByLabel('Giroconti in uscita')).not.toBeChecked()
  await dialog.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(card('Riserva')).toContainText('Predefinito per giroconti in entrata')
  const { data } = await archive.read()
  expect(data.booking!.sources).toEqual({ income: 'b', from: 'b', to: 'c' })
  expect(data.accounts).toEqual(sample().accounts)

  await page.reload()
  await page.getByRole('button', { name: 'Nuovo movimento' }).click()
  const source = dialog.getByLabel('Conto o carta')
  await expect(source).toHaveValue('a')
  await dialog.getByRole('radio', { name: 'Entrata' }).check()
  await expect(source).toHaveValue('b')
  await dialog.getByRole('radio', { name: 'Giroconto' }).check()
  await expect(dialog.getByRole('combobox', { name: 'Da', exact: true })).toHaveValue('b')
  await expect(dialog.getByRole('combobox', { name: 'A', exact: true })).toHaveValue('c')
  await dialog.getByRole('radio', { name: 'Uscita' }).check()
  await expect(source).toHaveValue('a')
  // Una scelta fatta a mano resta anche cambiando tipo.
  await source.selectOption('c')
  await dialog.getByRole('radio', { name: 'Entrata' }).check()
  await expect(source).toHaveValue('c')
})

test('partire da un conto preciso vale più dei predefiniti', async ({ page, archive }) => {
  const d = sample()
  d.booking = {
    defaults: { outgoing: 'confirmed', incoming: 'confirmed' },
    instruments: {},
    sources: { expense: 'k', income: 'a' },
  }
  await archive.write(d)
  await visit(page, archive, 'accounts', date)
  const dialog = page.getByRole('dialog')
  await page
    .locator('.fin-bank-grid > section')
    .filter({ has: page.getByRole('heading', { name: 'Riserva', exact: true }) })
    .getByRole('button', { name: 'Movimento' })
    .click()
  await expect(dialog.getByLabel('Conto o carta')).toHaveValue('c')
  await dialog.getByRole('radio', { name: 'Entrata' }).check()
  await expect(dialog.getByLabel('Conto o carta')).toHaveValue('c')
})

test('le altre pagine partono dalla scelta generale', async ({ page, archive }) => {
  const d = sample()
  d.booking = {
    defaults: { outgoing: 'confirmed', incoming: 'confirmed' },
    instruments: {},
    preferred: 'k',
  }
  await archive.write(d)
  const chosen = (id: string) =>
    page.locator('.content select').filter({ has: page.locator('option:checked[value="' + id + '"]') })
  await visit(page, archive, 'settings', date)
  await expect(chosen('k').first()).toBeVisible()
  // Dove serve un conto, la carta indica quello di addebito.
  await page.evaluate(() => (location.hash = 'reconcile'))
  await expect(page.getByRole('heading', { name: 'Controlla Famiglia' })).toBeVisible()
  await page.evaluate(() => (location.hash = 'forecast'))
  await expect(chosen('k').first()).toBeVisible()
  for (const id of ['capacity', 'simulator']) {
    await page.evaluate((hash) => (location.hash = hash), id)
    await expect(chosen('b').first(), id).toBeVisible()
  }
})

test.describe('telefono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('la carta delle spese si sceglie anche da Contabilizzazione', async ({ page, archive }) => {
    await archive.write(sample())
    await visit(page, archive, 'booking', date)
    await expect(page.getByRole('combobox', { name: 'Entrate', exact: true }).locator('option')).toHaveCount(4)
    await page.getByRole('combobox', { name: 'Spese e rimborsi' }).selectOption('k')
    await page.getByRole('button', { name: 'Salva preferenze' }).tap()
    await expect(page.getByText('Preferenze salvate.')).toBeVisible()
    await page.getByRole('button', { name: 'Nuovo movimento' }).tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel('Conto o carta')).toHaveValue('k')
    await page.keyboard.press('Escape')
    await page.evaluate(() => (location.hash = 'cards'))
    await expect(page.getByRole('button', { name: 'Predefinita per spese e rimborsi' })).toBeVisible()
    await page.getByRole('button', { name: 'Predefinita per spese e rimborsi' }).tap()
    await expect(dialog.getByRole('checkbox')).toHaveCount(2)
    for (const size of ['100%', '200%']) {
      await page.evaluate((s) => (document.documentElement.style.fontSize = s), size)
      expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  })
})
