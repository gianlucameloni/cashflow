import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'

const date = '2026-08-15'
function sample() {
  const d = blank()
  const start = '2026-07-01'
  d.accounts = [
    { id: 'a', name: 'Corrente', start, value: 500000 },
    { id: 'b', name: 'Riserva', start, value: 200000 },
  ]
  d.locks = [
    {
      id: 'l',
      account: 'b',
      name: 'Vincolo',
      start,
      end: '2026-12-31',
      value: 150000,
      rate: 3,
      tax: 26,
      basis: 365,
      interval: 3,
      release: 'none',
      notice: 0,
      paid: 'keep',
      pending: 'keep',
    },
  ]
  const move = { account: 'a', category: 'Casa' }
  d.moves = [
    { ...move, id: 'pay', name: 'Stipendio', start: '2026-08-03', value: 200000 },
    { ...move, id: 'rent', name: 'Affitto', start: '2026-08-04', value: -130000 },
    { ...move, id: 'food', name: 'Mercato', start: '2026-08-10', value: -5000 },
    { ...move, id: 'wait', name: 'Farmacia', start: '2026-08-14', value: -1000, status: 'pending' },
    { ...move, id: 'late', name: 'Luce', start: '2026-08-28', value: -7000, status: 'planned' },
    { ...move, id: 'soon', name: 'Rimborso atteso', start: '2026-08-20', value: 2500, status: 'planned' },
    { ...move, id: 'g', name: 'Giro futuro', kind: 'transfer', to: 'b', start: '2026-08-25', value: -9000 },
  ]
  return d
}

test('Dashboard: liquidità e conti nel primo schermo, totali con periodo e confronto', async ({
  page,
  archive,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await archive.write(sample())
  await visit(page, archive, 'home', date)
  const hero = page.locator('.hero')
  await expect(hero.locator('.big')).toBeInViewport({ ratio: 1 })
  await expect(hero.locator('.liquidity')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('heading', { name: 'I miei conti' })).toBeInViewport()
  // 7.000 + 2.000 - 1.300 - 50. L’uscita in attesa riduce solo la parte libera.
  await expect(hero.locator('.big')).toHaveText('7.650,00 €')
  await expect(hero.getByText(/^Libera/)).toContainText('6.140,00 €')
  await expect(hero.getByText(/^Vincolata/)).toContainText('1.500,00 €')
  await expect(page.getByRole('heading', { name: 'Liquidità', exact: true })).toHaveCount(0)
  const kpi = (name: string) => page.locator('.kpi').filter({ hasText: name })
  await expect(kpi('Entrate del mese')).toContainText('agosto 2026')
  await expect(kpi('Risparmio')).toContainText('+640,00 €')
  await expect(kpi('Risparmio')).toContainText('32% delle entrate')
  const change = (await kpi('Patrimonio netto').locator('small').textContent())!
  await kpi('Patrimonio netto').click()
  await expect(page.getByText(change, { exact: true })).toBeVisible()
  await page.goBack()
  await hero.getByRole('button', { name: /1 operazione in attesa/ }).click()
  await expect(page).toHaveURL(/#moves$/)
  await page.goBack()
  // Le sezioni nascoste restano indipendenti.
  await page.getByRole('button', { name: 'Personalizza' }).click()
  await page.getByLabel('Andamento del saldo').uncheck()
  await page.getByRole('button', { name: 'Fine', exact: true }).click()
  await expect(hero).toHaveCount(0)
  await expect(page.locator('.panel > .liquidity')).toContainText('Vincolata')
  await page.getByRole('button', { name: 'Personalizza' }).click()
  await page.getByLabel('Liquidità e vincoli').uncheck()
  await page.getByRole('button', { name: 'Fine', exact: true }).click()
  await expect(page.locator('.liquidity')).not.toContainText('Vincolata')
  await expect(page.locator('.liquidity')).toContainText('1 operazione in attesa')
})

test('Movimenti: prima i movimenti fino a oggi, senza selezioni nascoste', async ({ page, archive }) => {
  await archive.write(sample())
  await visit(page, archive, 'moves', date)
  const names = page.locator('.fin-ledger .fin-name strong')
  await expect(names).toHaveText(['Farmacia', 'Mercato', 'Affitto', 'Stipendio'])
  const next = page.getByRole('button', { name: /In arrivo e stime \(3\)/ })
  await expect(next).toHaveAttribute('aria-expanded', 'false')
  // +25 - 70. Il giroconto non cambia il totale.
  await expect(next).toContainText('-45,00 €')
  await page.getByLabel('Seleziona tutti (4)').check()
  await expect(page.getByText('4 selezionati')).toBeVisible()
  await next.click()
  await expect(names).toHaveText([
    'Rimborso atteso',
    'Giro futuro',
    'Luce',
    'Farmacia',
    'Mercato',
    'Affitto',
    'Stipendio',
  ])
  await page.getByLabel(/Seleziona Luce/).check()
  await expect(page.getByText('5 selezionati')).toBeVisible()
  await next.click()
  await expect(page.getByText('4 selezionati')).toBeVisible()
})

test('Movimenti: una ricerca apre le voci future e i filtri attivi sono contati', async ({
  page,
  archive,
}) => {
  await archive.write(sample())
  await visit(page, archive, 'moves', date)
  await page.getByLabel('Cerca movimenti').fill('luce')
  await expect(page.locator('.fin-ledger')).toHaveCount(1)
  await page.getByRole('button', { name: 'Azzera' }).click()
  await page.getByLabel('Conto o carta').selectOption('b')
  await expect(page.getByRole('button', { name: 'Filtri (1)' })).toBeVisible()
  await expect(page.locator('.fin-ledger')).toContainText(['Giro futuro'])
})

test.describe('telefono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('Calendario: sei settimane visibili e filtri a richiesta', async ({ page, archive }) => {
    await archive.write(sample())
    await visit(page, archive, 'calendar', date)
    // Agosto 2026 inizia di sabato e occupa sei settimane.
    await expect(page.getByLabel('2026-08-31')).toBeInViewport({ ratio: 1 })
    const bar = page.getByRole('group', { name: 'Accesso rapido' })
    const last = (await page.getByLabel('2026-08-31').boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual((await bar.boundingBox())!.y)
    const account = page.getByLabel('Conto corrente')
    await expect(account).toBeHidden()
    await page.getByRole('button', { name: 'Filtri' }).tap()
    await account.selectOption('b')
    await page.getByRole('button', { name: 'Filtri (1)' }).tap()
    await expect(account).toBeHidden()
    await expect(page.locator('.calendar-summary')).toContainText('2.090,00 €')
    for (const size of ['100%', '200%']) {
      await page.evaluate((s) => (document.documentElement.style.fontSize = s), size)
      expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  })
  test('Movimenti: ricerca a tutta larghezza e filtri nel pannello', async ({ page, archive }) => {
    await archive.write(sample())
    await visit(page, archive, 'moves', date)
    const search = (await page.getByLabel('Cerca movimenti').boundingBox())!
    expect(search.width).toBeGreaterThan(300)
    const source = page.getByLabel('Conto o carta')
    await expect(source).toBeHidden()
    await page.getByRole('button', { name: 'Filtri' }).tap()
    await source.selectOption('b')
    await page.getByRole('button', { name: 'Filtri (1)' }).tap()
    await expect(source).toBeHidden()
    await expect(page.locator('.fin-ledger')).toHaveCount(1)
  })
})
