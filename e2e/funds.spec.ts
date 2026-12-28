import { test, expect } from '@playwright/test'
import { blank } from '../src/data'
import { schema, validate } from '../src/schema'
import { today } from '../src/ledger'

test('converte un obiettivo, usa il fondo su una spesa esistente e verifica il margine da smartphone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const start = '2020-01-01'
  const archive = {
    version: 0,
    data: schema.parse({
      ...blank(),
      accounts: [{ id: 'bank', name: 'Conto principale', start, value: 100000, min: 10000 }],
      goals: [{ id: 'holiday', name: 'Vacanze', date: today(), saved: 20000, target: 80000 }],
      moves: [
        { id: 'hotel', name: 'Albergo', account: 'bank', start: today(), value: -5000, category: 'Vacanze' },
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
  await page.goto('/#funds')
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Converti in fondo' }).click()
  await page.getByRole('button', { name: 'Salva fondo' }).click()
  await page.getByRole('button', { name: 'Usa per una spesa' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Quota della spesa', { exact: false }).fill('50,00')
  await dialog.getByRole('button', { name: 'Conferma' }).click()
  await expect(dialog).toHaveCount(0)
  expect(archive.data.moves).toHaveLength(1)
  expect(archive.data.goals).toHaveLength(0)
  expect(archive.data.funds?.[0].changes[0]).toMatchObject({ value: -5000, move: 'hotel' })
  await page.locator('.cf-funds').getByRole('button', { name: 'Liquidità investibile' }).click()
  await expect(page.locator('.cf-fund-result')).toHaveText('700,00 €')
  await page.getByLabel('Riserva aggiuntiva (€)').fill('120')
  await expect(page.locator('.cf-fund-result')).toHaveText('580,00 €')
  await page.getByRole('button', { name: 'Nuovo movimento' }).click()
  await dialog.getByLabel('Descrizione').fill('Cena di viaggio')
  await dialog.getByLabel('Importo (€)').fill('31')
  await dialog.getByText('Dettagli Variabile').click()
  await dialog.getByLabel('Usa un fondo virtuale').selectOption({ index: 1 })
  await dialog.getByLabel('Quota coperta').fill('20')
  await dialog.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(dialog).toHaveCount(0)
  expect(archive.data.funds?.[0].changes.at(-1)).toMatchObject({
    value: -2000,
    move: archive.data.moves.at(-1)!.id,
  })
  await expect(page.locator('.cf-fund-result')).toHaveText('569,00 €')
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
