import { test, expect } from '@playwright/test'
import { schema, validate } from '../src/schema'
import { blank } from '../src/data'

test('riconcilia il CSV con una ricorrenza e verifica il saldo senza crearne una copia', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const archive = {
    version: 0,
    data: schema.parse({
      ...blank(),
      accounts: [{ id: 'bank', name: 'Banca', start: '2024-01-01', value: 100000 }],
      moves: [
        {
          id: 'abc',
          name: 'Affitto',
          start: '2024-01-31',
          account: 'bank',
          value: -40000,
          frequency: 'monthly',
          category: 'Casa',
          status: 'planned',
        },
      ],
    }),
  }
  await page.route('**/api', async (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON()
      const data = schema.parse(body.data)
      validate(data)
      archive.version++
      archive.data = data
    }
    await route.fulfill({ json: archive })
  })
  await page.goto('/#settings')
  const file = {
    name: 'estratto.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Data contabile;Causale;Importo\n01/03/2024;Affitto;-401,00'),
  }
  await page.getByLabel('File CSV').setInputFiles(file)
  const action = page.getByLabel('Azione riga 1')
  await expect(action).toHaveValue('skip')
  await action.selectOption({ index: 2 })
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Importa 1 movimento' }).click()
  await expect(page.getByText(/Abbinamenti inclusi/)).toBeVisible()
  expect(archive.data.moves[0].skip).toEqual(['2024-02-29'])
  await page.getByLabel('File CSV').setInputFiles(file)
  await expect(action).toHaveValue('skip')
  await page.getByRole('button', { name: 'Verifica saldi' }).click()
  await page.getByLabel('Data dell’estratto').fill('2024-03-01')
  await page.getByLabel('Saldo in banca').fill('599')
  await page.getByRole('button', { name: 'Salva confronto' }).click()
  await expect(page.getByText(/Saldo di riferimento salvato/)).toBeVisible()
  expect(archive.data.reconciliations).toEqual([{ account: 'bank', date: '2024-03-01', value: 59900 }])
  expect(archive.data.moves).toHaveLength(2)
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
