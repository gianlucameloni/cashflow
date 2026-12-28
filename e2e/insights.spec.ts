import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByText('Esplora la demo').click()
})

test('historical reports switch diagrams, reveal transactions and preserve saved filters', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.locator('[data-page="reports"]').click()
  await page
    .getByRole('combobox', { name: 'Periodo', exact: true })
    .selectOption({ label: 'Ultimi 365 giorni' })
  const chart = page.getByLabel('Grafico', { exact: true })
  const canvas = page.locator('.cf-chart canvas').first()
  for (const name of [
    'Andamento',
    'Composizione',
    'Treemap',
    'Flussi',
    'Mappa giornaliera',
    'Variazioni',
    'Categorie nel tempo',
    'Confronto annuale',
  ]) {
    await chart.selectOption({ label: name })
    await expect(canvas).toBeVisible()
  }
  await page.getByLabel('Raggruppa per').selectOption({ label: 'Esercente' })
  await page.getByRole('button', { name: 'Netflix', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Abbonamenti')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Salva report' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome').fill('Spesa per esercente')
  await dialog.getByRole('button', { name: 'Salva' }).click()
  await chart.selectOption({ label: 'Andamento' })
  await page.getByLabel('Report salvati').selectOption({ label: 'Spesa per esercente' })
  await expect(chart).toHaveValue('Confronto annuale')
  expect(errors).toEqual([])
})

test('budget, goals, valuations and recurring bills', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  await page.locator('[data-page="budget"]').click()
  await page.getByRole('button', { name: 'Nuovo budget' }).click()
  await dialog.getByLabel('Categoria').selectOption({ label: 'Casa' })
  await dialog.getByLabel('Limite').fill('990.50')
  await dialog.getByRole('button', { name: 'Salva budget' }).click()
  await expect(page.locator('.cf-insights')).toContainText('990,50')
  await page.locator('[data-page="goals"]').click()
  await page.getByRole('button', { name: 'Nuovo obiettivo' }).click()
  await dialog.getByLabel('Nome').fill('Emergenze')
  await dialog.getByLabel('Obiettivo (€)').fill('5000')
  await dialog.getByLabel('Accantonato').fill('1250')
  await dialog.getByRole('button', { name: 'Salva obiettivo' }).click()
  await expect(page.locator('.cf-insights')).toContainText('25%')
  await page.locator('[data-page="wealth"]').click()
  await page.getByRole('button', { name: 'Passività', exact: true }).click()
  await dialog.getByLabel('Nome').fill('Prestito casa')
  await dialog.getByLabel('Valore').fill('4567.89')
  await dialog.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(page.locator('.cf-insights')).toContainText('Prestito casa')
  await expect(page.locator('.cf-insights')).toContainText(/4[.]?567,89/)
  await page.locator('[data-page="subscriptions"]').click()
  await expect(page.locator('.cf-insights')).toContainText('Netflix')
})

test('gli importi dei riepiloghi restano allineati per riga anche con note ed etichette su più righe', async ({
  page,
}) => {
  for (const [section, title] of [
    ['wealth', 'Patrimonio netto'],
    ['assets', 'Attività e passività'],
    ['budget', 'Budget'],
    ['reports', 'Report'],
    ['merchants', 'Esercenti'],
    ['subscriptions', 'Abbonamenti'],
    ['investments', 'Panoramica ETF'],
    ['returns', 'Panoramica rendimenti'],
    ['performance', 'Performance'],
    ['capacity', 'Liquidità investibile'],
    ['simulator', 'Simulatore'],
    ['trends', 'Indicatori'],
    ['calendar', 'Calendario'],
    ['home', 'Dashboard'],
    ['baseline', 'Situazione iniziale'],
  ]) {
    await page.goto('/#' + section)
    await expect(page.locator('h1')).toHaveText(title)
    if (section === 'baseline')
      await page.getByRole('button', { name: /Passaggio .*Riepilogo e conferma/ }).click()
    const cards = page.locator('.metric-grid > *, .calendar-summary > .panel')
    await expect(cards.first(), section).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [1304, 390]) {
      await page.setViewportSize({ width, height: 844 })
      for (const size of ['100%', '200%']) {
        const offsets = await cards.evaluateAll((elements, size) => {
          document.documentElement.style.fontSize = size === '100%' ? '' : size
          const rows = new Map<number, number[]>()
          for (const el of elements) {
            const box = el.getBoundingClientRect()
            const amount = el.querySelector('.amount')!.getBoundingClientRect()
            const row = rows.get(box.top) ?? []
            row.push(amount.top)
            rows.set(box.top, row)
          }
          return Array.from(rows.values(), (tops) => Math.max(...tops) - Math.min(...tops))
        }, size)
        const scenario = section + ' · ' + width + ' px · ' + size
        expect(Math.max(...offsets), scenario).toBeLessThanOrEqual(1)
        if (width === 1304 && size === '100%') {
          expect(offsets.length, scenario).toBeLessThan(await cards.count())
          if (section === 'wealth') expect(offsets, scenario).toHaveLength(1)
        }
      }
    }
    await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  }
})
