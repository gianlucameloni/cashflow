import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import type { Data } from '../src/types'
import type { Lock } from '../src/yieldTypes'

const start = '2026-01-01'
function sample(): Data {
  const lock: Lock = {
    id: 'l1',
    name: 'Vincolo lungo',
    account: 'b',
    value: 1000000,
    start,
    end: '2027-01-01',
    rate: 2,
    basis: 365,
    tax: 26,
    interval: 0,
    release: 'full',
    notice: 0,
    paid: 'keep',
    pending: 'keep',
  }
  const etf = { isin: 'IE00B4L5Y983', provider: 'manual' as const, assetClass: 'Azionario', region: 'Mondo' }
  const buy = { portfolio: 'p', kind: 'opening' as const, date: start, fees: 0, tax: 0, price: 100 }
  return {
    ...blank(),
    accounts: [
      { id: 'a', name: 'Conto Zeta', start, value: 30000, min: 50000 },
      { id: 'b', name: 'Deposito Alfa', start, value: 3000000, kind: 'deposit', allowLocks: true },
    ],
    locks: [
      lock,
      { ...lock, id: 'l2', name: 'Vincolo breve', value: 500000, rate: 3, end: '2026-04-01' },
      {
        ...lock,
        id: 'l3',
        name: 'Vincolo futuro',
        value: 200000,
        rate: 1,
        start: '2026-03-01',
        end: '2027-03-01',
      },
    ],
    invest: {
      portfolios: [{ id: 'p', name: 'Portafoglio', account: 'a' }],
      instruments: [
        { ...etf, id: 'x', name: 'Fondo Mondo', ticker: 'XX', symbol: 'XX', market: 'XMIL' },
        {
          ...etf,
          isin: 'IE00B5BMR087',
          id: 'y',
          name: 'Fondo Europa',
          ticker: 'YY',
          symbol: 'YY',
          market: 'XMIL',
        },
      ],
      trades: [
        { ...buy, id: 't1', instrument: 'x', quantity: 1 },
        { ...buy, id: 't2', instrument: 'y', quantity: 5 },
      ],
      quotes: [{ instrument: 'x', date: '2026-01-09', price: 120, source: 'manual' }],
      plans: [],
    },
  }
}

// Adds one or more items to every other page that offers a table.
function full(): Data {
  const data = sample()
  const rate = { account: 'a', tax: 26, basis: 365 as const, interval: 3 }
  const terms = { start, close: 31, pay: 15, account: 'a' }
  const payout = { portfolio: 'p', instrument: 'y', kind: 'dividend' as const, quantity: 0, fees: 0 }
  data.accounts[0].allowRates = true
  data.cards = [
    { ...terms, id: 'c', name: 'Carta Zeta', limit: 100000, circuit: 'Visa', last4: '4321' },
    {
      ...terms,
      id: 'd',
      name: 'Carta Alfa',
      limit: 300000,
      openingDebt: 25000,
      openingDue: '2026-01-20',
    },
  ]
  data.rates = [
    { ...rate, id: 'r1', start, rate: 1 },
    { ...rate, id: 'r2', start: '2026-03-01', rate: 0.5 },
    { ...rate, id: 'r3', account: 'b', start, rate: 2.5 },
  ]
  data.duties = [
    { id: 'd1', account: 'b', start, interval: 12, kind: 'percent', base: 'closing', value: 0.2 },
  ]
  data.invest!.trades.push(
    { ...payout, id: 't3', date: '2026-01-08', price: 10, tax: 260 },
    { ...payout, id: 't4', date: '2026-01-05', price: 40, tax: 1040 },
  )
  data.assets = [
    { id: 'h', name: 'Casa', kind: 'Immobile', debt: false, history: [{ date: start, value: 20000000 }] },
    { id: 'v', name: 'Auto', kind: 'Veicolo', debt: false, history: [{ date: '2026-01-05', value: 900000 }] },
    { id: 'm', name: 'Mutuo casa', kind: 'Mutuo', debt: true, history: [{ date: start, value: 7000000 }] },
  ]
  return data
}

test('vincoli in tabella: ordine condiviso, dettagli, azioni e scelta per pagina', async ({
  archive,
  page,
}) => {
  await archive.write(sample())
  await visit(page, archive, 'locks')
  await expect(page.locator('.cf-lock')).toHaveCount(3)
  await page.getByRole('button', { name: 'Tabella' }).click()
  const table = page.getByRole('table', { name: 'Vincoli' })
  const names = table.locator('.data-row > th > span:first-child')
  await expect(names).toHaveText(['Vincolo breve', 'Vincolo lungo', 'Vincolo futuro'])
  await expect(table.locator('tfoot')).toContainText('15.000,00')
  const rate = table.getByRole('columnheader', { name: 'Tasso lordo' })
  await rate.getByRole('button').click()
  await expect(rate).toHaveAttribute('aria-sort', 'descending')
  await expect(page.getByRole('combobox', { name: 'Ordina per' })).toHaveValue('rate')
  await rate.getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(rate).toHaveAttribute('aria-sort', 'ascending')
  await expect(names).toHaveText(['Vincolo futuro', 'Vincolo lungo', 'Vincolo breve'])
  const more = table.getByRole('button', { name: 'Dettagli di Vincolo breve' })
  await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  await table.getByRole('button', { name: 'Fissa in alto' }).click()
  await expect(names.first()).toContainText('Vincolo breve')
  await table.getByRole('button', { name: 'Simula svincolo' }).click()
  await expect(page.getByRole('dialog')).toContainText('Vincolo breve')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(names.first()).toContainText('Vincolo breve')
  await page.getByRole('button', { name: 'Schede' }).click()
  await expect(page.locator('.cf-lock h2')).toHaveText(['Vincolo breve', 'Vincolo futuro', 'Vincolo lungo'])
  await page.goto(archive.url + '/#accounts')
  await expect(page.locator('.fin-account')).toHaveCount(2)
})

test('conti in tabella: gruppi, avvisi, conto scelto e importi riservati', async ({ archive, page }) => {
  await archive.write(sample())
  await page.addInitScript(() => {
    localStorage.setItem('list-view', '{"accounts":"table"}')
    localStorage.setItem('list-order', '{"accounts":{"by":"kind","grouped":true}}')
  })
  await visit(page, archive, 'accounts')
  const table = page.getByRole('table', { name: 'Conti' })
  await expect(table.locator('.data-group')).toHaveCount(2)
  await expect(table.locator('.data-group').first()).toContainText('300,00')
  await expect(table.locator('tfoot')).toContainText('30.300,00')
  const zeta = table.locator('.data-row').filter({ hasText: 'Conto Zeta' })
  await expect(zeta).toContainText('Sotto soglia')
  await table.getByRole('button', { name: 'Dettagli di Deposito Alfa' }).click()
  await table.getByRole('button', { name: 'Modifica Deposito Alfa' }).click()
  await expect(page.getByRole('dialog').getByLabel('Vincoli')).toBeChecked()
  await page.keyboard.press('Escape')
  await page.getByLabel('Nascondi importi').click()
  const blur = (e: Element) => getComputedStyle(e).filter
  expect(await zeta.locator('td .amount').first().evaluate(blur)).toContain('blur')
  expect(await zeta.locator('td').first().evaluate(blur)).toBe('none')
  await page.goto(archive.url + '/#home')
  await page.locator('.lineitem').filter({ hasText: 'Conto Zeta' }).first().click()
  await expect(table.getByRole('button', { name: 'Dettagli di Conto Zeta' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await expect(zeta).toBeFocused()
})

test('posizioni in tabella: titolo al costo in fondo e totale parziale', async ({ archive, page }) => {
  await archive.write(sample())
  await visit(page, archive, 'investments')
  await expect(page.locator('.inv-position')).toHaveCount(2)
  await page.getByRole('button', { name: 'Tabella' }).click()
  const table = page.getByRole('table', { name: 'Posizioni' })
  const rows = table.locator('.data-row')
  await table.getByRole('button', { name: 'Risultato' }).click()
  await expect(rows.first()).toContainText('XX')
  await expect(rows.first()).toContainText('+20,00')
  await table.getByRole('button', { name: 'Risultato' }).click()
  await expect(rows.last()).toContainText('Al costo')
  await expect(table.locator('tfoot')).toContainText('620,00')
  await expect(table.locator('tfoot')).toContainText('Parziale')
  await page.getByRole('button', { name: 'Schede' }).click()
  await expect(page.locator('.inv-position h3')).toHaveText(['XX · XMIL', 'YY · XMIL'])
})

test('carte in tabella: plafond, prossimo addebito, ordine e azioni', async ({ archive, page }) => {
  await archive.write(full())
  await visit(page, archive, 'cards')
  await page.getByRole('button', { name: 'Tabella' }).click()
  const table = page.getByRole('table', { name: 'Carte di credito' })
  const names = table.locator('.data-row > th > span:first-child')
  const alfa = table.locator('.data-row').filter({ hasText: 'Carta Alfa' })
  await expect(alfa).toContainText('2.750,00')
  await expect(alfa).toContainText('20/01/2026')
  await expect(table.locator('tfoot')).toContainText('3.750,00')
  await table.getByRole('button', { name: 'Plafond' }).click()
  await expect(page.getByRole('combobox', { name: 'Ordina per' })).toHaveValue('limit')
  await expect(names).toHaveText(['Carta Alfa', 'Carta Zeta'])
  await table.getByRole('button', { name: 'Dettagli di Carta Alfa' }).click()
  await expect(table).toContainText('Estratti conto')
  await table.getByRole('button', { name: 'Modifica Carta Alfa' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('tassi in tabella: condizioni in vigore, prossimo tasso e modifica', async ({ archive, page }) => {
  await archive.write(full())
  await visit(page, archive, 'rates')
  await page.getByRole('button', { name: 'Tabella' }).click()
  const table = page.getByRole('table', { name: 'Tassi e costi' })
  const zeta = table.locator('.data-row').filter({ hasText: 'Conto Zeta' })
  await expect(zeta).toContainText('1%')
  await expect(zeta).toContainText('0,5% dal 01/03/2026')
  await table.getByRole('button', { name: 'Tasso lordo' }).click()
  const names = table.locator('.data-row > th > span:first-child')
  await expect(names).toHaveText(['Deposito Alfa', 'Conto Zeta'])
  await expect(names.locator('..').first().locator('..')).toContainText('0,2% annuo')
  await table.getByRole('button', { name: 'Dettagli di Conto Zeta' }).click()
  await expect(table.getByRole('button', { name: 'Fissa in alto' })).toHaveCount(0)
  await table.getByRole('button', { name: 'Modifica tasso del 01/03/2026' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('operazioni e dividendi in tabella: ordine prima del limite, totali ed eliminazione', async ({
  archive,
  page,
}) => {
  const data = full()
  const buy = data.invest!.trades[0]
  for (let i = 0; i < 45; i++)
    data.invest!.trades.push({ ...buy, id: 'x' + i, kind: 'buy', date: '2026-01-06', price: 1 + i })
  await archive.write(data)
  await visit(page, archive, 'trades')
  await page.getByRole('button', { name: 'Tabella' }).click()
  const table = page.getByRole('table', { name: 'Operazioni' })
  const rows = table.locator('.data-row')
  await expect(rows).toHaveCount(40)
  await expect(rows.first()).toContainText('08/01/2026')
  // The most expensive trade is the oldest, so it was outside the first forty.
  await table.getByRole('button', { name: 'Controvalore' }).click()
  await expect(rows.first()).toContainText('500,00')
  await expect(rows.first()).toContainText('Posizione iniziale')
  await page.getByRole('button', { name: 'Mostra altri risultati' }).click()
  await expect(rows).toHaveCount(49)

  await page.goto(archive.url + '/#dividends')
  await page.getByRole('button', { name: 'Tabella' }).click()
  const payouts = page.getByRole('table', { name: 'Dividendi' })
  await expect(payouts.locator('tfoot')).toContainText('37,00')
  await payouts.getByRole('button', { name: 'Netto' }).click()
  await expect(payouts.locator('.data-row').first()).toContainText('29,60')
  await payouts.getByRole('button', { name: /^Dettagli di Dividendo .* 05\/01\/2026$/ }).click()
  page.once('dialog', (d) => d.accept())
  await payouts.getByRole('button', { name: /^Elimina Dividendo/ }).click()
  await expect(payouts.locator('.data-row')).toHaveCount(1)
  const saved = (await archive.read()).data.invest!.trades
  expect(saved.some((t) => t.id === 't4')).toBe(false)
  expect(saved).toHaveLength(48)
})

test('strumenti, beni e debiti in tabella: azioni sull’elemento giusto dopo l’ordinamento', async ({
  archive,
  page,
}) => {
  await archive.write(full())
  await visit(page, archive, 'instruments')
  await page.getByRole('button', { name: 'Tabella' }).click()
  const table = page.getByRole('table', { name: 'Strumenti' })
  await table.getByRole('button', { name: 'Ticker' }).click()
  await table.getByRole('button', { name: 'Ticker' }).click()
  await expect(table.locator('.data-row').first()).toContainText('IE00B5BMR087')
  await table.getByRole('button', { name: 'Dettagli di Fondo Europa' }).click()
  await table.getByRole('button', { name: 'Modifica YY · XMIL' }).click()
  await expect(page.getByRole('dialog').getByLabel('ISIN')).toHaveValue('IE00B5BMR087')
  await page.keyboard.press('Escape')

  await page.goto(archive.url + '/#assets')
  await page.getByRole('button', { name: 'Tabella' }).click()
  const assets = page.getByRole('table', { name: 'Beni e debiti' })
  await expect(assets.locator('.data-group')).toHaveText([
    /Altre attività.*209\.000,00/,
    /Altre passività.*70\.000,00/,
  ])
  await assets.getByRole('button', { name: 'Valore' }).click()
  await assets.getByRole('button', { name: 'Valore' }).click()
  await expect(assets.locator('.data-row > th > span:first-child')).toHaveText(['Auto', 'Casa', 'Mutuo casa'])
  await assets.getByRole('button', { name: 'Dettagli di Auto' }).click()
  await assets.getByRole('button', { name: 'Modifica' }).click()
  await expect(page.getByRole('dialog').getByLabel('Nome')).toHaveValue('Auto')
})

test('la vista preferita vale ovunque e segnala le pagine diverse', async ({ archive, page }) => {
  await archive.write(full())
  await visit(page, archive, 'display')
  const general = page.getByRole('group', { name: 'Vista preferita' })
  await general.getByRole('button', { name: 'Tabella' }).click()
  for (const id of [
    'accounts',
    'cards',
    'rates',
    'locks',
    'investments',
    'trades',
    'instruments',
    'dividends',
    'assets',
  ]) {
    await page.goto(archive.url + '/#' + id)
    await expect(page.locator('.data-table'), id).toHaveCount(1)
  }
  await page.goto(archive.url + '/#locks')
  await page.getByRole('button', { name: 'Schede' }).click()
  await page.reload()
  await expect(page.locator('.cf-lock')).toHaveCount(3)
  await page.goto(archive.url + '/#display')
  await expect(general.getByRole('button', { name: 'Tabella' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status')).toContainText('Pagine con vista Schede')
  await page.getByRole('button', { name: 'Usa Tabella ovunque' }).click()
  await expect(page.getByRole('status')).toBeEmpty()
  await page.goto(archive.url + '/#locks')
  await expect(page.locator('.data-table')).toHaveCount(1)
})

test.describe('telefono', () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true })
  for (const id of [
    'accounts',
    'cards',
    'rates',
    'locks',
    'investments',
    'trades',
    'instruments',
    'dividends',
    'assets',
  ])
    test(id + ' · colonne nei dettagli, bersagli da 44 px e testo al 200%', async ({ archive, page }) => {
      const data = full()
      data.accounts[0].value = -123456789
      await archive.write(data)
      await visit(page, archive, id)
      await page.getByRole('button', { name: 'Tabella' }).tap()
      const table = page.locator('.data-table')
      const more = table.locator('.data-expand button').first()
      await more.tap()
      const hidden = id === 'assets' ? 'th small.when-hidden-2' : '.data-pairs > .when-hidden-2'
      await expect(table.locator(hidden).first()).toBeVisible()
      const box = (await more.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      const fits = () =>
        page.evaluate(() => {
          const box = document.querySelector('.data-table')!
          const inside = [...box.querySelectorAll('.amount')].every((e) => {
            const r = e.getBoundingClientRect()
            const cell = e.closest('td, th')!.getBoundingClientRect()
            return !r.width || (r.left >= cell.left - 1 && r.right <= cell.right + 1)
          })
          return (
            inside &&
            box.querySelector('table')!.offsetWidth <= box.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth
          )
        })
      expect(await fits()).toBe(true)
      if (id === 'accounts') await expect(table).toContainText('Liquidità insufficiente')
      await page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('.data-table, .data-table *')]
        const sizes = all.map((e) => parseFloat(getComputedStyle(e).fontSize))
        all.forEach((e, i) => (e.style.fontSize = sizes[i] * 2 + 'px'))
      })
      expect(await fits()).toBe(true)
    })
})
