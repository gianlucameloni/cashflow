import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import { demo } from '../src/demo'

const date = '2026-08-15'
function sample() {
  const d = blank()
  const start = '2026-08-01'
  d.accounts = [
    { id: 'a', name: 'Corrente', start, value: 500000 },
    { id: 'b', name: 'Riserva', start, value: 0 },
  ]
  const move = { account: 'a', category: 'Alimentari' }
  d.moves = [
    { ...move, id: 'food', name: 'Mercato', start: '2026-08-04', value: -121230 },
    { ...move, id: 'g', name: 'Risparmio', kind: 'transfer', to: 'b', start: '2026-08-05', value: -30000 },
    { ...move, id: 'x', name: 'Pranzo', start: '2026-08-06', value: -2000 },
    { ...move, id: 'y', name: 'Quota amici', start: '2026-08-06', value: 2000 },
  ]
  d.budgets = [
    { id: 'spent', category: 'Alimentari', month: '2026-08', value: 100000 },
    { id: 'all', category: '', month: '2026-08', value: 140000 },
  ]
  return d
}

for (const width of [1440, 390])
  test('giroconto neutro nel calendario · ' + width, async ({ page, archive }) => {
    await page.setViewportSize({ width, height: 900 })
    await archive.write(sample())
    await visit(page, archive, 'calendar', date)
    const transfer = page.getByLabel('2026-08-05')
    await expect(transfer).toHaveAccessibleDescription('Giroconto')
    await expect(transfer.getByTitle('Giroconto')).toBeVisible()
    await expect(transfer.locator('.positive, b.amount')).toHaveCount(0)
    // Entrate e uscite che si compensano restano un importo, non un giroconto.
    const even = page.getByLabel('2026-08-06')
    await expect(even).toHaveAccessibleDescription('Movimenti')
    await expect(even.locator('b')).toHaveClass(/muted/)
    await expect(page.getByLabel('2026-08-04').locator('b')).toHaveText('-1.212,30 €')
  })

test('ricerca da tastiera con importo, conto, privacy e azioni', async ({ page, archive }) => {
  await archive.write(sample())
  await visit(page, archive, 'home', date)
  const dialog = page.getByRole('dialog')
  const field = dialog.getByRole('searchbox')
  // The shortcut is registered after the first paint.
  await expect(async () => {
    await page.keyboard.press('Control+k')
    await expect(field).toBeVisible({ timeout: 500 })
  }).toPass()
  await field.fill('ris')
  const hit = dialog.getByRole('button', { name: /Risparmio/ })
  await expect(hit).toContainText('Corrente → Riserva')
  await expect(hit.locator('.amount')).toHaveText('300,00 €')
  const buttons = dialog.locator('.cf-hits button')
  await page.keyboard.press('ArrowDown')
  await expect(buttons.first()).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(field).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(buttons.last()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#moves$/)
  await page.keyboard.press('Control+k')
  await field.fill('privacy')
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveClass(/private/)
  await page.keyboard.press('Control+k')
  await field.fill('mercato')
  await expect(dialog.locator('.amount')).toHaveCSS('filter', 'blur(7px)')
  await field.fill('nuovo')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Nuovo movimento' })).toBeVisible()
})

test('avvisi urgenti separati dalle previsioni', async ({ page, archive }) => {
  const data = sample()
  data.moves.push({
    id: 'later',
    name: 'Cena',
    start: '2026-08-20',
    account: 'a',
    value: -30000,
    category: 'Svago',
    status: 'planned',
  })
  await archive.write(data)
  await visit(page, archive, 'home', date)
  await page.getByRole('button', { name: /Avvisi · 2 1 urgente/ }).click()
  const rows = page.locator('.alert-action')
  await expect(rows.first()).toContainText('Budget superato')
  await expect(rows.first()).toContainText('Urgente')
  await expect(rows.last()).toContainText('Supererai il budget')
  await expect(rows.last()).not.toContainText('Urgente')
})

test.describe('telefono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('bersagli da 44 px e nuovo movimento dalla ricerca del menu', async ({ page, archive }) => {
    const data = sample()
    data.rates = [
      { id: 'r', account: 'a', start: '2026-08-01', rate: 2, tax: 26, basis: 365, interval: 3 },
    ]
    await archive.write(data)
    await visit(page, archive, 'home', date)
    const small = async (selector: string) => {
      const all = page.locator(selector)
      await expect(all.first()).toBeVisible()
      for (const b of await all.all()) {
        const box = (await b.boundingBox())!
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      }
    }
    await small('.switcher button')
    expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Altro', exact: true }).tap()
    await page.getByRole('button', { name: 'Cerca in Cashflow' }).tap()
    await page.getByRole('searchbox').fill('nuovo')
    await page.getByRole('dialog').getByRole('button', { name: 'Nuovo movimento' }).tap()
    const form = page.getByRole('dialog', { name: 'Nuovo movimento' })
    await expect(form).toBeVisible()
    await page.waitForTimeout(300)
    await expect(form).toBeVisible()
    await page.goBack()
    await expect(form).toBeHidden()
    await expect(page).toHaveURL(/#home$/)
    await page.goto(archive.url + '/#rates')
    await small('.cf-terms button.icon')
  })
})

test('riquadri e avvisi leggibili nel tema scuro', async ({ page, archive }) => {
  await page.addInitScript(() => (localStorage.theme = 'dark'))
  await archive.write(sample())
  await visit(page, archive, 'home', date)
  const contrast = await page.evaluate(() => {
    const light = (color: string) => {
      const [r, g, b] = color.match(/[\d.]+/g)!.map((v) => +v / 255)
      const f = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    return ['purple', 'pink', 'gold', 'alert'].map((name) => {
      const box = document.body.appendChild(document.createElement('div'))
      box.className = name
      const style = getComputedStyle(box)
      const back = light(style.backgroundColor)
      const text = light(style.color)
      box.remove()
      return { back, ratio: (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05) }
    })
  })
  for (const c of contrast) {
    expect(c.back).toBeLessThan(0.1)
    expect(c.ratio).toBeGreaterThanOrEqual(4.5)
  }
})

test('la ricerca trova l’azione e Movimenti apre l’importazione del conto filtrato', async ({
  page,
  archive,
}) => {
  await archive.write(demo('2026-08'))
  await visit(page, archive, 'home', '2026-08-15')
  await page.getByRole('button', { name: 'Cerca in Cashflow' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('importa')
  await dialog.getByRole('button', { name: /^Importa estratto conto/ }).click()
  await expect(page).toHaveURL(/#import$/)
  await page.evaluate(() => (location.hash = 'moves'))
  await page.getByLabel('Conto o carta').selectOption({ label: 'Spese di casa' })
  await page.getByRole('button', { name: 'Importa estratto conto' }).click()
  await expect(page.getByLabel('Strumento').locator('option:checked')).toHaveText('Spese di casa')
})
