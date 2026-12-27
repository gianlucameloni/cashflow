import { test, expect } from '@playwright/test'
import { blank } from '../src/data'
import { schema, validate } from '../src/schema'
import { today } from '../src/ledger'

test('debito pregresso e nuove condizioni con anteprima per carta e serie', async ({ page }) => {
  const start = '2024-01-01'
  const archive = {
    version: 0,
    data: schema.parse({
      ...blank(),
      accounts: [{ id: 'bank', name: 'Banca', value: 100000, start }],
      moves: [
        {
          id: 'rent',
          start,
          name: 'Affitto',
          kind: 'expense',
          account: 'bank',
          frequency: 'monthly',
          category: 'Casa',
          value: -25000,
        },
      ],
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
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  const save = async (name: string) => {
    await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  await page.locator('[data-page=cards]').first().click()
  await page.getByRole('button', { name: 'Nuova carta' }).click()
  await dialog.getByLabel('Nome', { exact: true }).fill('Carta A')
  await dialog.getByLabel('Debito iniziale (€)').fill('250')
  await dialog.getByLabel('Primo addebito previsto').fill('2098-01-01')
  await save('Salva carta')
  expect(archive.data.cards[0].openingDebt).toBe(25000)
  await page.getByRole('button', { name: 'Modifica Carta A' }).click()
  const scope = dialog.getByLabel('Decorrenza condizioni')
  await expect(scope).toHaveValue('today')
  await scope.selectOption('future')
  await dialog.getByLabel('Valide dal').fill('2099-01-01')
  await dialog.getByLabel('Giorno di addebito').fill('21')
  await expect(dialog.getByText('Anteprima per un acquisto', { exact: false })).toBeVisible()
  await save('Salva carta')
  expect(archive.data.cards[0].openingDue).toBe('2098-01-01')
  expect(archive.data.cards[0].changes?.[0]).toMatchObject({ pay: 21, start: '2099-01-01' })
  await page.locator('[data-page=recurring]').first().click()
  await page.getByRole('button', { name: 'Modifica Affitto' }).click()
  await expect(dialog.getByLabel('Modifica dal')).toHaveValue(today())
  await dialog.getByLabel('Modifica dal').fill('2098-12-10')
  await dialog.getByLabel('Importo (€)').fill('300')
  await expect(dialog.getByText('Anteprima ricorrenza')).toBeVisible()
  await save('Salva movimento')
  expect(archive.data.moves[0]).toMatchObject({ end: '2098-12-31', value: -25000 })
  expect(archive.data.moves[1]).toMatchObject({ start: '2099-01-01', value: -30000 })
})
