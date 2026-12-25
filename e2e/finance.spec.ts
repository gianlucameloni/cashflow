import { test, expect, type Page } from '@playwright/test'
import { blank } from '../src/data'
import { schema, validate } from '../src/schema'
import { forecast, shift } from '../src/model'

async function open(page: Page) {
  const archive = { version: 0, data: blank() }
  await page.route('**/api', async (route) => {
    const req = route.request()
    if (req.method() === 'PUT') {
      const payload = req.postDataJSON()
      expect(payload.version).toBe(archive.version)
      const next = schema.parse(payload.data)
      validate(next)
      archive.version++
      archive.data = next
    }
    await route.fulfill({ json: archive })
  })
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  const navigate = (name: string) =>
    page
      .locator('[data-page="' + name + '"]')
      .first()
      .click()
  const save = async (name: string) => {
    await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  async function account(name: string) {
    await navigate('accounts')
    await page.getByRole('button', { name: 'Nuovo conto', exact: true }).click()
    await dialog.getByLabel('Nome', { exact: true }).fill(name)
    await dialog.getByLabel('Saldo iniziale (€)').fill('1200')
    await save('Salva conto')
  }
  await account('Corrente')
  return { archive, navigate, dialog, save, account }
}

test('spesa ricorrente sulla carta, addebito e rettifica di una sola occorrenza', async ({ page }) => {
  const { archive, navigate, dialog, save } = await open(page)
  await navigate('cards')
  await page.getByRole('button', { name: 'Nuova carta' }).click()
  await dialog.getByLabel('Nome', { exact: true }).fill('Carta di prova')
  await dialog.getByLabel('Ultime 4 cifre').fill('4321')
  await dialog.getByLabel('Giorno di addebito').fill('15')
  await save('Salva carta')
  await page.getByRole('button', { name: 'Movimento', exact: true }).click()
  await dialog.getByLabel('Descrizione').fill('Cinema')
  await dialog.getByLabel('Importo (€)').fill('24,90')
  await dialog.getByLabel('Categoria', { exact: true }).fill('Svago')
  await dialog.getByLabel('Frequenza').selectOption({ label: 'Ogni mese' })
  await save('Salva movimento')
  const month = archive.data.moves[0].start.slice(0, 7)
  const next = shift(month, 1)
  expect(forecast(archive.data, next).rows[14].total).toBe(117510)
  await page
    .getByRole('button', { name: /Chiusura / })
    .first()
    .click()
  await expect(dialog.getByText(/Cinema/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Chiudi' }).click()
  await navigate('moves')
  await page.getByRole('button', { name: 'Modifica Cinema' }).click()
  await dialog.getByLabel('Importo (€)').fill('30,25')
  await save('Salva movimento')
  expect(forecast(archive.data, next).bills.map((b) => b.sum)).toEqual([-3025, -2490])
})

test('giroconto e riconciliazione modificano i saldi senza generare spesa', async ({ page }) => {
  const { archive, dialog, save, account } = await open(page)
  await account('Riserva')
  await page.getByRole('button', { name: 'Movimento', exact: true }).first().click()
  await dialog.getByRole('combobox', { name: 'Tipo', exact: true }).selectOption('transfer')
  await dialog.getByLabel('Descrizione').fill('Sposta fondi')
  await dialog.getByLabel('Importo (€)').fill('150')
  await dialog.getByRole('combobox', { name: 'A', exact: true }).selectOption({ label: 'Riserva' })
  await save('Salva movimento')
  await page.getByRole('button', { name: 'Riconcilia' }).first().click()
  await dialog.getByLabel('Saldo effettivo (€)').fill('1049')
  await save('Registra rettifica')
  const month = archive.data.moves[0].start.slice(0, 7)
  const plan = forecast(archive.data, month)
  expect(plan.expense).toBe(0)
  expect(plan.rows.at(-1)?.total).toBe(239900)
})

test('una regola suggerisce esercente e categoria, le quote devono quadrare', async ({ page }) => {
  const { archive, navigate, dialog, save } = await open(page)
  await navigate('categories')
  await page.getByLabel('La descrizione contiene').fill('COOP')
  await page.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: 'Alimentari' })
  await page.getByLabel('Esercente', { exact: true }).fill('Coop')
  await page.getByRole('button', { name: 'Aggiungi regola' }).click()
  await expect(page.getByText('COOP → Alimentari · Coop')).toBeVisible()
  await page.getByRole('button', { name: 'Nuovo movimento' }).click()
  await dialog.getByLabel('Descrizione').fill('Pagamento Coop')
  await dialog.getByLabel('Importo (€)').fill('100')
  await dialog.getByRole('button', { name: 'Dividi tra categorie' }).click()
  await expect(dialog.getByLabel('Categoria 1')).toHaveValue('Alimentari')
  await dialog.getByLabel('Categoria 2').fill('Casa')
  const quotas = dialog.getByLabel('Quota (€)')
  await quotas.first().fill('65,50')
  await quotas.last().fill('35')
  await dialog.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(dialog.getByRole('alert')).toContainText('totale')
  await quotas.last().fill('34,50')
  await save('Salva movimento')
  expect(archive.data.moves[0]).toMatchObject({
    merchant: 'Coop',
    value: -10000,
    splits: [
      { category: 'Alimentari', value: -6550 },
      { category: 'Casa', value: -3450 },
    ],
  })
})
