import { expect } from '@playwright/test'
import { open, test, visit } from './archive'
import { demo } from '../src/demo'
import { groups, pages, sectionOf } from '../src/pages'

const date = '2026-08-15'
const sections = groups.flatMap((g) => g.sections)

test('ogni collegamento precedente apre la pagina nella sua sezione', async ({ page, archive }) => {
  expect(new Set(pages.map((p) => p.id)).size).toBe(41)
  expect(sections).toHaveLength(10)
  await page.setViewportSize({ width: 1440, height: 900 })
  await archive.write(demo('2026-08'))
  await visit(page, archive, 'home', date)
  const nav = page.getByRole('navigation')
  await expect(nav.locator('[data-page]')).toHaveCount(sections.length)
  // Tutte le sezioni entrano senza scorrere.
  expect(await nav.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
  await expect(nav.locator('[data-page]').last()).toBeInViewport({ ratio: 1 })
  for (const { id, title, tab } of pages) {
    await page.evaluate((hash) => (location.hash = hash), id)
    await expect(page.locator('h1')).toHaveText(title)
    const section = sectionOf(id)!
    const bell = page.locator('.alert-bell')
    if (id === 'notifications') {
      await expect(nav.locator('[aria-current=page]')).toHaveCount(0)
      await expect(bell).toHaveAttribute('aria-current', 'page')
    } else await expect(nav.locator('[aria-current=page]')).toHaveText(section.label)
    if (section.pages.length > 1) {
      await expect(page.getByRole('tab', { selected: true })).toHaveText(tab)
      await expect(page.getByRole('tabpanel', { name: tab, exact: true })).toBeVisible()
    } else await expect(page.getByRole('tablist', { name: section.label })).toHaveCount(0)
  }
})

test('barra laterale con sezioni e preferiti su una riga anche sul desktop stretto', async ({
  page,
  archive,
}) => {
  await archive.write(demo('2026-08'))
  await page.addInitScript(
    (ids) => localStorage.setItem('nav-stars', JSON.stringify(ids)),
    pages.map((p) => p.id),
  )
  await visit(page, archive, 'calendar', date)
  const links = page.locator('aside .cf-links button span')
  await expect(links).toHaveCount(sections.length + pages.length)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440, 1251, 1100, 961]) {
    await page.setViewportSize({ width, height: 900 })
    const broken = await links.evaluateAll((labels) =>
      labels
        .filter((label) => {
          const range = document.createRange()
          range.selectNodeContents(label)
          return (
            range.getClientRects().length !== 1 ||
            label.scrollWidth > label.clientWidth ||
            label.getBoundingClientRect().right > label.parentElement!.getBoundingClientRect().right
          )
        })
        .map((label) => label.textContent),
    )
    expect(broken, String(width)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.getByRole('button', { name: 'Comprimi menu' }).click()
  await expect(page.locator('aside')).toHaveCSS('width', '74px')
  await page.getByRole('button', { name: 'Espandi menu' }).click()
  await expect(links.first()).toBeVisible()
})

test('schede da tastiera, Indietro, ricerca e preferiti', async ({ page, archive }) => {
  await archive.write(demo('2026-08'))
  await visit(page, archive, 'budget', date)
  const tab = (name: string) => page.getByRole('tab', { name, exact: true })
  await tab('Budget').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Obiettivi')).toBeFocused()
  await expect(page).toHaveURL(/#budget$/)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#goals$/)
  await expect(tab('Obiettivi')).toBeFocused()
  await page.keyboard.press('End')
  await expect(tab('Liquidità investibile')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Budget')).toBeFocused()
  await page.goBack()
  await expect(page).toHaveURL(/#budget$/)
  // La ricerca trova una scheda dal suo nome o da quello della sezione.
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('investimenti')
  await expect(dialog.getByRole('button', { name: /^Dividendi/ })).toContainText('Investimenti')
  await dialog.getByRole('searchbox').fill('dividendi')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#dividends$/)
  const star = page.locator('.page-star')
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await open(page, 'home')
  const pinned = page.locator('.cf-pinned').getByRole('button', { name: 'Dividendi' })
  await pinned.click()
  await expect(page).toHaveURL(/#dividends$/)
  await page.getByRole('button', { name: 'Rimuovi preferito' }).click()
  await expect(pinned).toHaveCount(0)
})

test.describe('telefono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('le sezioni lunghe usano un elenco e quelle brevi le schede', async ({ page, archive }) => {
    await archive.write(demo('2026-08'))
    await visit(page, archive, 'calendar', date)
    await page.getByRole('tab', { name: 'Previsioni' }).tap()
    await expect(page).toHaveURL(/#forecast$/)
    for (const { label, pages } of sections.filter((s) => s.pages.length > 3)) {
      await page.evaluate((hash) => (location.hash = hash), pages[0].id)
      const list = page.getByRole('combobox', { name: label, exact: true })
      await expect(list.locator('option')).toHaveText(pages.map((p) => p.tab))
      await list.selectOption(pages.at(-1)!.id)
      await expect(page.locator('h1')).toHaveText(pages.at(-1)!.title)
    }
    await page.getByRole('button', { name: 'Altro', exact: true }).tap()
    await page.getByRole('navigation').getByRole('button', { name: 'Conti e carte', exact: true }).tap()
    await page.getByRole('combobox', { name: 'Conti e carte', exact: true }).selectOption('locks')
    await expect(page).toHaveURL(/#locks$/)
    await page.getByRole('button', { name: /^Avvisi · \d/ }).first().tap()
    await expect(page).toHaveURL(/#notifications$/)
  })
  test('la campanella resta accanto ai titoli lunghi', async ({ page, archive }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await archive.write(demo('2026-08'))
    await visit(page, archive, 'settings', date)
    for (const { id, title } of pages) {
      await page.evaluate((hash) => (location.hash = hash), id)
      await expect(page.locator('h1')).toHaveText(title)
      const [name, bell] = await Promise.all([
        page.locator('h1').boundingBox(),
        page.locator('.alert-bell').boundingBox(),
      ])
      expect(bell!.y, id).toBeLessThan(name!.y + name!.height)
      expect(bell!.x, id).toBeGreaterThanOrEqual(name!.x + name!.width)
      expect(await page.evaluate(() => document.body.scrollWidth - innerWidth), id).toBeLessThanOrEqual(0)
    }
  })
  test('nessuna scheda esce dallo schermo, anche con testo al 200%', async ({ page, archive }) => {
    await archive.write(demo('2026-08'))
    await visit(page, archive, 'home', date)
    for (const size of ['100%', '200%']) {
      await page.evaluate((s) => (document.documentElement.style.fontSize = s), size)
      for (const { pages } of sections.filter((s) => s.pages.length > 1)) {
        await page.evaluate((hash) => (location.hash = hash), pages[0].id)
        await expect(page.locator('h1')).toHaveText(pages[0].title)
        const wide = await page
          .locator('.section-tabs')
          .evaluate((e) =>
            Math.max(...[e, ...e.querySelectorAll('*')].map((x) => x.getBoundingClientRect().right)),
          )
        expect(wide, pages[0].id + ' ' + size).toBeLessThanOrEqual(390)
      }
    }
  })
})
