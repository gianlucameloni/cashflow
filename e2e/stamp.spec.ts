import { test, visit } from './archive'
import { expect } from '@playwright/test'
import { blank } from '../src/data'

const start = '2026-12-27'
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Rome' })

test('verifica il primo bollo dal calendario e controlla la liquidità sul solo conto di addebito', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...blank(),
    accounts: [
      { id: 'a', name: 'Deposito', start, value: 100000 },
      { id: 'b', name: 'Altro conto', start, value: 100000 },
    ],
    duties: [{ id: 'd', account: 'a', start, interval: 12, kind: 'percent', base: 'closing', value: 0.2 }],
    locks: [
      {
        id: 'l',
        account: 'a',
        name: 'Vincolo',
        start,
        rate: 1,
        basis: 365,
        tax: 26,
        end: '2027-12-27',
        interval: 0,
        value: 99901,
        release: 'none',
        notice: 0,
        paid: 'keep',
        pending: 'keep',
      },
    ],
  })
  await visit(page, archive, 'calendar', start)
  await page.getByRole('button', { name: '2026-12-31' }).click()
  // Start with a visible partial estimate even on a short initial period.
  const go = page.getByRole('button', { name: 'Verifica in Tassi e costi' })
  await go.click()
  await page.getByRole('button', { name: 'Modifica bollo del 27/12/2026' }).click()
  const form = page.getByRole('dialog')
  await form.getByText('Correggi primo periodo di bollo').click()
  await form.getByText('Intero periodo dal 01/01/2026').click()
  await form.getByText('Anteprima modifica').click()
  await expect(form).toContainText('365/365 giorni')
  await form.getByText('Conferma modifica').click()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.duties?.[0].firstPeriodStart).toBe('2026-01-01')
  await page.goto(archive.url + '/?check#calendar')
  await page.getByRole('button', { name: '2026-12-31' }).click()
  await page.getByText('Calcolo del bollo').click()
  await expect(page.getByText('365/365 giorni', { exact: false })).toBeVisible()
  await expect(page.locator('.daily-balance .alert')).toContainText('1,01')
  await page.goto(archive.url + '/?check2#notifications')
  await page.getByRole('button', { name: /Liquidità insufficiente/ }).click()
  await expect(page.locator('.fin-account .alert')).toContainText('1,01')
  await expect(page.locator('.fin-account .alert')).toContainText('31/12/2026')
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('debito in corso, anteprima dinamica e bollo incluso nel solo addebito della carta', async ({
  archive,
  page,
}) => {
  await archive.write({ ...blank(), accounts: [{ id: 'a', name: 'Corrente', start, value: 60000 }] })
  await visit(page, archive, 'cards', start)
  await page.getByRole('button', { name: 'Nuova carta' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Nome', { exact: true }).fill('Test')
  const amount = form.getByLabel('Debito iniziale (€)')
  await amount.fill('600')
  await expect(form.getByLabel('Estratto ancora aperto')).toBeChecked()
  await form.getByLabel('Imposta di bollo sull’estratto conto').check()
  await expect(form.getByRole('status')).toContainText('602,00')
  await amount.fill('77,47')
  await expect(form.getByRole('status')).toContainText('77,47')
  await amount.fill('77,48')
  await expect(form.getByRole('status')).toContainText('79,48')
  await amount.fill('600')
  await form.getByRole('button', { name: 'Salva carta' }).click()
  await expect(form).toBeHidden()
  const saved = (await archive.read()).data
  expect(saved.cards[0]).toMatchObject({ openingInCycle: true, openingDue: '2027-01-15' })
  await page.goto(archive.url + '/?check#calendar')
  await page.getByRole('button', { name: 'Mese successivo' }).click()
  await page.getByRole('button', { name: '2027-01-15' }).click()
  await expect(page.getByRole('button', { name: /Addebito Test/ })).toContainText('602,00')
  await page.getByText(/Bollo incluso/).click()
  await expect(page.getByText('Spese iniziali dell’estratto')).toContainText('600,00')
  await expect(page.locator('.daily-balance .alert')).toContainText('2,00')
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('propone il ciclo aperto per una carta preesistente e rispetta la scelta salvata', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...blank(),
    accounts: [{ id: 'a', name: 'Corrente', start, value: 100000 }],
    cards: [
      {
        id: 'c',
        name: 'Test',
        account: 'a',
        start,
        close: 31,
        pay: 15,
        limit: 150000,
        openingDebt: 60000,
        openingDue: '2027-01-15',
        stamp: { amount: 200, threshold: 7747 },
      },
    ],
  })
  await visit(page, archive, 'cards', start)
  const form = page.getByRole('dialog')
  const correct = async () => {
    await page.getByRole('button', { name: 'Modifica Test' }).click()
    await form.getByLabel('Decorrenza condizioni').selectOption('correction')
  }
  await correct()
  const check = form.getByLabel('Estratto ancora aperto')
  await expect(check).toBeChecked()
  await expect(form.getByRole('status')).toContainText('602,00')
  expect((await archive.read()).data.cards[0].openingInCycle).toBeUndefined()
  await check.uncheck()
  page.once('dialog', (dialog) => dialog.accept())
  await form.getByRole('button', { name: 'Salva carta' }).click()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.cards[0].openingInCycle).toBe(false)
  await page.goto(archive.url + '/?saved#cards')
  await correct()
  await expect(check).not.toBeChecked()
})
