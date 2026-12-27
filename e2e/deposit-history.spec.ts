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
  await form.getByText('Rettifica importi calcolati').click()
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

test('la durata calcola la scadenza prima dei dati iniziali e consente una data manuale', async ({
  page,
}) => {
  await page.locator('[data-page=locks]').click()
  await page.getByRole('button', { name: 'Nuovo vincolo' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  const form = page.getByRole('dialog')
  await form.getByLabel('Vincolo già attivo al saldo iniziale').check()
  const start = form.getByLabel('Decorrenza', { exact: true })
  const duration = form.getByRole('combobox', { name: 'Durata', exact: true })
  const end = form.getByLabel('Scadenza', { exact: true })
  await expect(duration).toBeVisible()
  await start.fill('2024-02-29')
  await duration.selectOption({ label: '48 mesi' })
  await expect(end).toHaveValue('2028-02-29')
  await duration.selectOption({ label: '60 mesi' })
  await expect(end).toHaveValue('2029-02-28')
  await start.fill('2024-05-31')
  await expect(end).toHaveValue('2029-05-31')
  await end.fill('2029-06-02')
  await expect(duration).toHaveValue('')
  await start.fill('2024-05-30')
  await expect(end).toHaveValue('2029-06-02')
  const positions = await Promise.all(
    [
      start,
      duration,
      end,
      form.getByLabel('Tasso annuo lordo'),
      form.getByText(/Situazione all’apertura/),
      form.getByLabel('Note contrattuali'),
    ].map(async (field) => (await field.boundingBox())!.y),
  )
  expect(positions).toEqual([...positions].sort((a, b) => a - b))
})
