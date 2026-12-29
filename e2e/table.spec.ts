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

test.describe('telefono', () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true })
  for (const id of ['accounts', 'locks', 'investments'])
    test(id + ' · colonne nei dettagli, bersagli da 44 px e testo al 200%', async ({ archive, page }) => {
      const data = sample()
      data.accounts[0].value = -123456789
      await archive.write(data)
      await visit(page, archive, id)
      await page.getByRole('button', { name: 'Tabella' }).tap()
      const table = page.locator('.data-table')
      const more = table.locator('.data-expand button').first()
      await more.tap()
      await expect(table.locator('.data-pairs > .when-hidden-2').first()).toBeVisible()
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
