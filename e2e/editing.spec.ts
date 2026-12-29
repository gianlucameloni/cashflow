import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import { closing } from '../src/closing'
import { budgetSummary } from '../src/analytics'
import { entries, forecast } from '../src/model'
import type { Data } from '../src/types'

const start = '2026-01-01'
const names = ['Zeta', 'Alfa', 'Beta']
function sample(): Data {
  return {
    ...blank(),
    accounts: names.map((name, i) => ({
      id: 'a' + i,
      name: 'Conto ' + name,
      start,
      value: 100000 * (1 + i),
      color: '#123456',
    })),
    cards: names.map((name, i) => ({
      id: 'c' + i,
      name: 'Carta ' + name,
      start,
      account: 'a0',
      limit: 200000,
      close: 31,
      pay: 15,
      color: '#123456',
    })),
    moves: [{ id: 'm', name: 'Cena', category: 'Cena', account: 'c0', start, value: -4000 }],
    budgets: [{ id: 'b', month: '2026-01', category: 'Cena', value: 10000 }],
  }
}

function totals(data: Data) {
  const lines = entries(data, start, '2026-01-31')
  return {
    january: closing(data, '2026-01'),
    budget: budgetSummary(data.budgets[0], data.budgets, lines, '2026-01-31'),
    cash: forecast(data, '2026-02').rows[14].balances,
  }
}

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  timezoneId: 'Europe/Rome',
  reducedMotion: 'reduce',
})

test('salvare il colore conserva ordine, conto proposto e importi', async ({ archive, page }) => {
  const data = sample()
  await archive.write(data)
  await visit(page, archive, 'accounts')
  const dialog = page.getByRole('dialog')
  const pending = dialog.getByText('Modifiche non salvate')
  for (const name of ['Conto', 'Carta']) {
    if (name === 'Carta') await page.goto(archive.url + '/#cards')
    const edits = page.locator('.fin-bank-grid button[aria-label^="Modifica "]')
    await page.getByRole('button', { name: 'Modifica ' + name + ' Zeta' }).tap()
    await expect(pending).toBeHidden()
    const field = dialog.getByLabel('Colore', { exact: true })
    await field.fill('#007755')
    await expect(pending).toBeInViewport({ ratio: 1 })
    await field.fill('#123456')
    await expect(pending).toBeHidden()
    await field.fill('#007755')
    const button = dialog.getByRole('button', { name: 'Salva ' + name.toLowerCase() })
    await expect(button).toBeInViewport({ ratio: 1 })
    await button.tap()
    await expect(dialog).toBeHidden()
    await page.reload()
    await expect(edits).toHaveCount(names.length)
    expect(await edits.evaluateAll((es) => es.map((e) => e.ariaLabel))).toEqual(
      names.map((n) => 'Modifica ' + name + ' ' + n),
    )
  }
  await page.getByRole('button', { name: 'Nuova carta' }).tap()
  await expect(dialog.getByLabel('Conto di addebito')).toHaveValue('a0')
  const saved = (await archive.read()).data
  expect(saved.accounts[0].color).toBe('#007755')
  expect(saved.cards[0].color).toBe('#007755')
  expect(totals(saved)).toEqual(totals(data))
})

test('istituto anche uguale al titolo e tipologia in Conti e Dashboard, broker modificabile', async ({
  page,
  archive,
}) => {
  const data = sample()
  data.accounts[0].kind = 'broker'
  data.accounts[1].bank = 'Istituto prova'
  data.accounts[2].bank = '  CONTO BETA  '
  await archive.write(data)
  await visit(page, archive, 'accounts')
  const subtitles = page.locator('.fin-account-title + .fin-sub')
  await expect(subtitles).toHaveText([
    'Conto broker',
    'Istituto prova · Conto corrente',
    'CONTO BETA · Conto corrente',
  ])
  await page.getByRole('button', { name: 'Modifica Conto Zeta' }).tap()
  const form = page.getByRole('dialog')
  await form.getByLabel('Broker', { exact: true }).fill('Broker prova')
  await form.getByRole('button', { name: 'Salva conto' }).tap()
  await expect(subtitles).toHaveText([
    'Broker prova · Conto broker',
    'Istituto prova · Conto corrente',
    'CONTO BETA · Conto corrente',
  ])
  await page.getByRole('button', { name: 'Dashboard', exact: true }).tap()
  await expect(page.locator('.lineitem:has(.brand-tile) span small')).toHaveText([
    'Broker prova · Conto broker',
    'Istituto prova · Conto corrente',
    'CONTO BETA · Conto corrente',
  ])
  await expect(page.locator('.chart canvas').first()).toBeVisible()
})

test('ordine manuale e alfabetico persistono per elenco senza cambiare il conto proposto', async ({
  archive,
  page,
}) => {
  await archive.write(sample())
  const initial = await archive.read()
  await visit(page, archive, 'accounts')
  const order = page.getByRole('combobox', { name: 'Ordina per' })
  const dialog = page.getByRole('dialog')
  const titles = page.locator('.fin-account-title h3')
  await order.selectOption('name')
  await expect(titles).toHaveText(['Conto Alfa', 'Conto Beta', 'Conto Zeta'])
  await order.selectOption('manual')
  await dialog.getByLabel('Sposta su Conto Zeta').tap()
  await dialog.getByText('Annulla').tap()
  await expect(order).toHaveValue('name')
  await order.selectOption('manual')
  await dialog.getByLabel('Sposta su Conto Zeta').tap()
  await dialog.getByText('Salva ordine').tap()
  await page.reload()
  await expect(titles).toHaveText(['Conto Alfa', 'Conto Zeta', 'Conto Beta'])
  await page.goto(archive.url + '/#cards')
  await expect(order).toHaveValue('archive')
  await order.selectOption('name')
  await page.getByRole('button', { name: /Inverti ordine/ }).tap()
  await page.getByText('Nuova carta', { exact: true }).tap()
  const picker = dialog.getByLabel('Conto di addebito')
  await expect(picker.locator('option')).toHaveText(['Conto Alfa', 'Conto Zeta', 'Conto Beta'])
  await expect(picker).toHaveValue('a0')
  await dialog.getByText('Annulla').tap()
  await page.goto(archive.url + '/#moves')
  await expect(page.getByLabel('Conto o carta').locator('option')).toHaveText([
    'Tutti gli strumenti',
    'Conto Alfa',
    'Conto Zeta',
    'Conto Beta',
    'Carta Zeta',
    'Carta Beta',
    'Carta Alfa',
  ])
  expect(await archive.read()).toEqual(initial)
})

test('modifica il portafoglio scelto dopo il riordino senza spostare i collegamenti', async ({
  archive,
  page,
}) => {
  const data = sample()
  data.invest = {
    portfolios: [
      { id: 'p1', name: 'Zeta', account: 'a0' },
      { id: 'p2', name: 'Alfa', account: 'a1' },
    ],
    instruments: [],
    trades: [],
    plans: [],
    quotes: [],
  }
  await archive.write(data)
  await visit(page, archive, 'portfolios')
  await page.getByRole('combobox', { name: 'Ordina per' }).selectOption('name')
  await expect(page.locator('.broker-desc strong')).toHaveText(['Alfa', 'Zeta'])
  await page.getByRole('button', { name: 'Modifica Alfa' }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Conto di regolamento')).toHaveValue('a1')
  await dialog.getByLabel('Nome', { exact: true }).fill('Beta')
  await dialog.getByRole('button', { name: 'Salva', exact: true }).tap()
  await expect(dialog).toBeHidden()
  expect((await archive.read()).data.invest?.portfolios).toEqual([
    data.invest.portfolios[0],
    { ...data.invest.portfolios[1], name: 'Beta' },
  ])
})

test('priorità delle tipologie, tre criteri, conti fissati e subtotali separati', async ({
  archive,
  page,
}) => {
  const data = sample()
  data.accounts[1].kind = 'deposit'
  data.accounts.push({ ...data.accounts[0], name: 'Conto Delta', id: 'd', value: 400000 })
  data.accounts.push({ ...data.accounts[0], name: 'Conto Gamma', id: 'g', value: 300000 })
  await archive.write(data)
  const before = await archive.read()
  await visit(page, archive, 'accounts')
  const dialog = page.getByRole('dialog')
  const open = page.getByRole('button', { name: /Personalizza/ })
  const titles = page.locator('.fin-account-title h3')
  await open.tap()
  await dialog.getByLabel('Criterio 1').selectOption('kind')
  await dialog.getByLabel('Direzione 1').selectOption('custom')
  await dialog.getByLabel('Sposta su Conto deposito').tap()
  await dialog.getByLabel('Raggruppa per tipologia').check()
  const add = dialog.getByText('Aggiungi criterio')
  await add.tap()
  await dialog.getByLabel('Criterio 2', { exact: true }).selectOption('free')
  await add.tap()
  await dialog.getByLabel('Direzione 3').selectOption('desc')
  await expect(add).toHaveCount(0)
  await dialog.getByLabel('Fissa in alto Conto Zeta').tap()
  const expected = ['Conto Zeta', 'Conto Alfa', 'Conto Delta', 'Conto Gamma', 'Conto Beta']
  await expect(dialog.locator('.list-order-item > span').filter({ hasText: /Conto [A-Z]/ })).toHaveText(
    expected.map((x, i) => i + 1 + '. ' + x),
  )
  await dialog.getByText('Salva ordine').tap()
  await page.reload()
  await expect(titles).toHaveText(expected)
  const groups = page.locator('.wallet-group')
  await expect(groups).toHaveCount(3)
  await expect(groups.first().locator(':scope > summary')).toContainText('In evidenza')
  await expect(groups.locator('summary .amount')).toHaveText([/1\.000,00/, /2\.000,00/, /10.000,00/])
  await groups.last().locator(':scope > summary').tap()
  await expect(titles.last()).toBeHidden()
  await groups.last().locator(':scope > summary').tap()
  await page.getByLabel('Nascondi importi').tap()
  expect(
    await groups
      .first()
      .locator('.amount')
      .first()
      .evaluate((el) => getComputedStyle(el).filter),
  ).toContain('blur')
  await page.getByLabel('Nascondi importi').tap()
  await page.getByRole('button', { name: /Inverti ordine/ }).tap()
  await expect(titles).toHaveText([expected[0], ...expected.slice(2), expected[1]])
  await page.getByRole('button', { name: /Inverti ordine/ }).tap()
  await open.tap()
  await dialog.getByText('Ripristina predefinito').tap()
  await dialog.getByText('Annulla').tap()
  await expect(titles).toHaveText(expected)
  await page.goto(archive.url + '/#home')
  await expect(
    page
      .locator('.lineitem')
      .filter({ hasText: /Conto [A-Z]/ })
      .first(),
  ).toContainText('Conto Zeta')
  await page.goto(archive.url + '/#accounts')
  await open.tap()
  await dialog.getByText('Ripristina predefinito').tap()
  await dialog.getByText('Salva ordine').tap()
  await expect(groups).toHaveCount(0)
  await expect(titles).toHaveText(data.accounts.map((a) => a.name))
  expect(await archive.read()).toEqual(before)
})

test('ordine precedente, più elementi fissati e inversione da tastiera', async ({ archive, page }) => {
  await archive.write(sample())
  await visit(page, archive, 'cards')
  await page.evaluate(() =>
    localStorage.setItem('list-order', JSON.stringify({ cards: { by: 'za' }, accounts: { by: 'az' } })),
  )
  await page.reload()
  const cards = page.locator('.fin-personal-card .fin-truncate')
  await expect(cards).toHaveText(['Carta Zeta', 'Carta Beta', 'Carta Alfa'])
  await page.getByRole('button', { name: /Inverti ordine/ }).press('Enter')
  await expect(cards).toHaveText(['Carta Alfa', 'Carta Beta', 'Carta Zeta'])
  const open = page.getByRole('button', { name: /Personalizza/ })
  await open.press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Fissa in alto Carta Beta').press('Enter')
  await dialog.getByLabel('Fissa in alto Carta Zeta').press('Enter')
  await dialog.getByLabel('Sposta su Carta Zeta').press('Enter')
  await dialog.getByText('Salva ordine').press('Enter')
  await expect(open).toBeFocused()
  await page.reload()
  await expect(cards).toHaveText(['Carta Zeta', 'Carta Beta', 'Carta Alfa'])
  await open.press('Enter')
  await dialog.getByLabel('Sblocca Carta Beta').press('Enter')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(cards).toHaveText(['Carta Zeta', 'Carta Beta', 'Carta Alfa'])
  await page.getByRole('button', { name: 'Nuova carta' }).tap()
  await expect(dialog.getByLabel('Conto di addebito')).toHaveValue('a0')
  await expect(dialog.getByLabel('Conto di addebito').locator('option')).toHaveText([
    'Conto Alfa',
    'Conto Beta',
    'Conto Zeta',
  ])
})

test('bollo titoli dal portafoglio agli interessi', async ({ archive, page }) => {
  const data = sample()
  data.accounts[0].kind = 'broker'
  data.invest = {
    portfolios: [{ id: 'p', name: 'Alfa', account: 'a0' }],
    instruments: [
      {
        id: 's',
        name: 'ETF',
        ticker: 'SWDA',
        market: 'XMIL',
        isin: 'IE00B4L5Y983',
        provider: 'manual',
        symbol: 'SWDA',
        distribution: 'acc',
        assetClass: 'Azionario',
        region: 'Mondo',
      },
    ],
    trades: [
      {
        id: 't',
        portfolio: 'p',
        instrument: 's',
        date: start,
        kind: 'opening',
        quantity: 500,
        price: 100,
        fees: 0,
        tax: 0,
      },
    ],
    quotes: [],
    plans: [],
  }
  await archive.write(data)
  await visit(page, archive, 'rates')
  await page.getByRole('button', { name: 'Investimenti → Portafogli' }).tap()
  await page.getByRole('button', { name: 'Modifica Alfa' }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Bollo sul portafoglio titoli').check()
  await dialog.getByLabel('Decorrenza del bollo').fill(start)
  await dialog.getByRole('button', { name: 'Salva', exact: true }).tap()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(/Bollo titoli · 0,2%/)).toBeVisible()
  expect((await archive.read()).data.invest?.portfolios[0].duty).toEqual({ start, rate: 0.2, interval: 12 })
  await page.goto(archive.url + '/#rates')
  await page.getByRole('button', { name: 'Modifica in Investimenti' }).tap()
  await page.getByRole('button', { name: 'Modifica Alfa' }).tap()
  await dialog.getByLabel('Decorrenza del bollo').fill('2026-12-28')
  await dialog.getByRole('button', { name: 'Intero periodo dal 01/01/2026' }).tap()
  await expect(dialog.getByLabel('Inizio del primo periodo di bollo')).toHaveValue(start)
  await dialog.getByRole('button', { name: 'Salva', exact: true }).tap()
  await expect(dialog).toBeHidden()
  await archive.restart()
  await page.goto(archive.url + '/#rates')
  await page.reload()
  const broker = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Conto Zeta' }) })
    .last()
  await expect(broker).toContainText('Primo bollo dal 01/01/2026')
  await expect(broker).toContainText('Dal 28/12/2026')
  await expect(broker).not.toContainText('Nessun addebito impostato')
  await page.goto(archive.url + '/#maturities')
  await expect(page.getByText('Nessun evento per questa selezione.')).toBeVisible()
  await expect(page.getByText('Calcolo del bollo')).toHaveCount(0)
  await page.goto(archive.url + '/#interest')
  await page.getByText('Calcolo del bollo').click()
  await expect(page.getByText('Totale stimato')).toContainText('100,00')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
