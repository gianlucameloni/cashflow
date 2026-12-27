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
  await dialog.getByLabel('Fonte quotazioni').selectOption('twelve')
  await expect(dialog.getByLabel('Simbolo del fornitore')).toHaveValue('SWDA')
  await save()
  expect(archive.data.invest?.instruments[0].market).toBe('XMIL')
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
  await page.goto('/#plans')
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
