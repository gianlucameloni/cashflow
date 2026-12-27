import { expect, test, type Page } from '@playwright/test'
import { blank } from '../src/data'
import { schema, validate } from '../src/schema'
import { entries, forecast } from '../src/model'
import { wealthAt } from '../src/analytics'

async function open(page: Page) {
  const archive = { version: 0, data: blank() }
  archive.data.accounts = [{ id: 'bank', name: 'Conto preesistente', start: '2025-01-01', value: 90000 }]
  archive.data.locks = [
    {
      id: 'existing',
      name: 'Vincolo prova',
      account: 'bank',
      start: '2024-12-01',
      end: '2026-01-01',
      opening: { date: '2025-01-01' },
      value: 50000,
      rate: 3.65,
      basis: 365,
      interval: 0,
      tax: 26,
      notice: 0,
      release: 'none',
      paid: 'keep',
      pending: 'keep',
    },
  ]
  archive.data.moves = [
    {
      id: 'food',
      name: 'Acquisto',
      value: -2000,
      start: '2025-01-06',
      account: 'bank',
      category: 'Alimentari',
    },
  ]
  await page.route('**/api', async (route) => {
    if (route.request().method() === 'PUT') {
      const payload = route.request().postDataJSON()
      expect(payload.version).toBe(archive.version)
      const next = schema.parse(payload.data)
      validate(next)
      archive.version++
      archive.data = next
    }
    await route.fulfill({ json: archive })
  })
  await page.goto('/#baseline')
  await page.getByLabel('Data di riferimento', { exact: true }).fill('2025-02-14')
  await page.getByRole('button', { name: 'Inizia', exact: true }).click()
  const dialog = page.getByRole('dialog')
  async function account(name: string, date: string, value: string) {
    await page.getByRole('button', { name: 'Nuovo conto', exact: true }).click()
    await expect(dialog.getByLabel('Data saldo iniziale')).toHaveValue('2025-02-14')
    await expect(dialog.getByLabel('Remunerazione')).not.toBeChecked()
    await expect(dialog.getByLabel('Vincoli')).not.toBeChecked()
    if (name === 'Riserva') await dialog.getByLabel('Vincoli').check()
    await dialog.getByLabel('Nome', { exact: true }).fill(name)
    await dialog.getByLabel('Data saldo iniziale').fill(date)
    await dialog.getByLabel('Saldo iniziale (€)').fill(value)
    await dialog.getByRole('button', { name: 'Salva conto' }).click()
    await expect(dialog).toBeHidden()
  }
  return { archive, dialog, account }
}

test('la procedura salva una volta sola e conserva movimenti e date dei singoli conti', async ({ page }) => {
  const { archive, dialog, account } = await open(page)
  await account('Corrente', '2025-02-14', '1200')
  await account('Riserva', '2025-02-20', '500')
  const next = () => page.getByRole('button', { name: 'Avanti', exact: true }).click()
  await next()
  await page.getByRole('button', { name: 'Nuova carta', exact: true }).click()
  await dialog.getByLabel('Nome', { exact: true }).fill('Carta di prova')
  await dialog.getByLabel('Conto di addebito').selectOption({ label: 'Corrente' })
  await dialog.getByLabel('Debito iniziale (€)').fill('80')
  await expect(dialog.getByLabel('Primo addebito previsto')).toHaveValue('2025-02-15')
  await dialog.getByRole('button', { name: 'Salva carta', exact: true }).click()
  await expect(dialog).toBeHidden()
  for (const name of [
    'Depositi e vincoli esistenti',
    'Interessi maturati',
    'Attività e passività',
    'Ricorrenze in essere',
    'Riepilogo e conferma',
  ]) {
    await next()
    await expect(page.locator('.cf-opening-guide h2')).toHaveText(name)
  }
  expect(archive.version).toBe(0)
  await expect(page.locator('.cf-opening-number').filter({ hasText: 'Patrimonio netto' })).toContainText(
    /2[.]?000,00/,
  )
  await expect(
    page.locator('.cf-opening-group').filter({ hasText: 'Lordo iniziale sul vincolo' }),
  ).toContainText('1,55')
  await expect(page.getByText(/Questi conti iniziano dopo/)).toContainText('Riserva')
  await page.getByRole('button', { name: 'Conferma e salva' }).click()
  await expect(page).toHaveURL(/#home$/)
  expect(archive.version).toBe(1)
  const d = archive.data
  expect(d.baselineDate).toBe('2025-02-14')
  expect(d.accounts.find((a) => a.name === 'Riserva')?.allowLocks).toBe(true)
  expect(d.accounts.map((a) => a.start)).toEqual(['2025-01-01', '2025-02-14', '2025-02-20'])
  expect(d.moves.map((m) => m.id)).toEqual(['food'])
  expect(entries(d, '2025-02-01', '2025-02-28')).toEqual([])
  const rows = forecast(d, '2025-02', '', true).rows
  expect(rows[13].cardDebt).toBe(8000)
  expect(rows[14].cardDebt).toBe(0)
  expect(wealthAt([], rows[13]).net).toBe(wealthAt([], rows[14]).net)
  expect(rows[19].total).toBe(250000)
})

test('la bozza può essere scartata su schermo stretto senza aggiornare il registro', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { archive, account } = await open(page)
  await account('Conto di prova', '2025-02-14', '160')
  for (let i = 1; i <= 7; i++) {
    await page.getByRole('button', { name: new RegExp('Passaggio ' + i) }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
  await expect(page.locator('.cf-opening-group')).toHaveCount(6)
  await page.getByRole('button', { name: 'Rivedi Conti' }).click()
  await expect(page.getByText('Conto di prova', { exact: true })).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Esci', exact: true }).click()
  await expect(page).toHaveURL(/#home$/)
  expect(archive.version).toBe(0)
  expect(archive.data.accounts).toHaveLength(1)
})

test('la bozza crea insieme il conto broker e il portafoglio mantenendo il conto corrente', async ({
  page,
}) => {
  const { archive, dialog } = await open(page)
  await page.getByRole('button', { name: /Passaggio 5/ }).click()
  await page.getByRole('button', { name: 'Nuovo portafoglio' }).click()
  await dialog.getByLabel('Dove si trova').selectOption('broker')
  await expect(dialog.getByLabel('Data saldo iniziale')).toHaveValue('2025-02-14')
  await dialog.getByLabel('Saldo iniziale del broker').fill('500')
  await dialog.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: /Passaggio 7/ }).click()
  expect(archive.version).toBe(0)
  await page.getByRole('button', { name: 'Conferma e salva' }).click()
  await expect(page).toHaveURL(/#home$/)
  expect(archive.version).toBe(1)
  expect(archive.data.accounts).toHaveLength(2)
  expect(archive.data.accounts[1]).toMatchObject({ start: '2025-02-14', kind: 'broker', value: 50000 })
  expect(archive.data.invest?.portfolios[0].account).toBe(archive.data.accounts[1].id)
})
