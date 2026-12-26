import { test, expect } from '@playwright/test'
import { today } from '../src/model'
import { offsetDays } from '../src/analytics'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByText('Esplora la demo').click()
})

test('inserisce un vincolo precedente al saldo e corregge il maturato', async ({ page }) => {
  await page.locator('[data-page=locks]').click()
  const form = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Nuovo vincolo' }).click()
  await form.getByLabel('Vincolo già attivo al saldo iniziale').check()
  await form.getByLabel('Nome del vincolo').fill('Preesistente')
  await form.getByLabel('Capitale originario').fill('2000')
  await form.getByLabel('Capitale residuo nominale').fill('1250')
  await form.getByLabel('Tasso annuo lordo').fill('3')
  await form.getByLabel('Interessi lordi maturati e non liquidati').fill('10.85')
  await form.getByLabel('Cedole nette già incassate').fill('70')
  await expect(form).toContainText('10,85')
  await form.getByRole('button', { name: 'Salva vincolo' }).click()
  const card = page.locator('section').filter({ hasText: 'Preesistente' })
  await expect(card).toContainText(/1[.]?250,00/)
})
test('confronta il rendimento prima di salvare una revisione a data specifica', async ({ page }) => {
  await page.locator('[data-page=locks]').click()
  await page.getByRole('button', { name: 'Modifica Deposito 12 mesi' }).click()
  const form = page.getByRole('dialog')
  await expect(form.getByLabel('Come vuoi applicare')).toHaveValue('now')
  await form.getByLabel('Come vuoi applicare').selectOption('specific')
  const when = offsetDays(today(), 3)
  await form.getByLabel('Data di variazione').fill(when)
  await form.getByLabel('Tasso annuo lordo').fill('4.25')
  await form.getByRole('button', { name: 'Anteprima modifica' }).click()
  await expect(form).toContainText('Impatto della modifica')
  await form.getByRole('button', { name: 'Conferma modifica' }).click()
  await page.getByText('Storico condizioni').click()
  await expect(page.locator('.cf-lock')).toContainText('4,25%')
  await expect(page.locator('.cf-lock')).toContainText('3,5%')
})
