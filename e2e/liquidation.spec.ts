import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import { demo } from '../src/demo'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test('la stima segue le quotazioni alla data scelta e la sola aliquota salvata', async ({
  archive,
  page,
}) => {
  const start = '2026-01-01'
  const date = '2026-01-12'
  const { instruments, portfolios, trades } = demo('2026-01').invest!
  const opening = {
    ...trades[0],
    kind: 'opening' as const,
    date: start,
    price: 100,
    quantity: 100,
    fees: 0,
    tax: 0,
  }
  await archive.write({
    ...blank(),
    accounts: [{ id: portfolios[0].account, name: 'Corrente', start, value: 2800000 }],
    invest: {
      instruments,
      portfolios,
      trades: [opening],
      plans: [],
      quotes: [{ instrument: opening.instrument, price: 120, source: 'manual', date }],
    },
  })
  await visit(page, archive, 'wealth', date)
  const panel = page.getByRole('region', { name: 'Simulazione di vendita' })
  await expect(panel).toContainText('39.480,00')
  await expect(panel).toContainText('-520,00')
  await page.getByLabel('Situazione al').fill('2026-01-11')
  await expect(panel).toContainText('Stima incompleta')
  await expect(panel).not.toContainText('39.480,00')
  await page.getByLabel('Situazione al').fill(date)
  await panel.getByRole('button', { name: /Guida/ }).tap()
  await expect(panel.getByRole('tooltip')).toContainText('costo medio')
  await page.keyboard.press('Escape')
  await panel.locator('summary').tap()
  await expect(panel).toContainText('26%')
  await page.getByRole('button', { name: 'Nascondi importi' }).tap()
  await expect(panel.locator('.amount').first()).toHaveCSS('filter', /blur/)
  await page.getByRole('button', { name: 'Nascondi importi' }).tap()
  await panel.getByRole('button', { name: /Modifica aliquote/ }).tap()
  const edit = page.getByRole('button', { name: /Modifica SWDA/ })
  await edit.tap()
  const dialog = page.getByRole('dialog')
  const rate = dialog.getByLabel('Aliquota sulle plusvalenze (%)')
  await expect(rate).toHaveValue('26')
  await rate.fill('0')
  await dialog.getByRole('button', { name: 'Annulla' }).tap()
  await edit.tap()
  await expect(rate).toHaveValue('26')
  await rate.fill('101')
  await dialog.getByRole('button', { name: 'Salva', exact: true }).tap()
  await expect(dialog).toContainText('tra 0 e 100')
  await rate.fill('12,5')
  await dialog.getByRole('button', { name: 'Salva', exact: true }).tap()
  await expect(dialog).toBeHidden()
  await archive.restart()
  expect((await archive.read()).data.invest!.instruments[0].gainTaxRate).toBe(12.5)
  await page.goto(archive.url + '/?reload#wealth')
  await expect(panel).toContainText('39.750,00')
  await expect(panel).toContainText('-250,00')
  await expect(page.locator('.cf-metric').first()).toContainText('40.000,00')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})
