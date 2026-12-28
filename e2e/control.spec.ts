import { test, expect } from '@playwright/test'
import { demo } from '../src/demo'
import { today } from '../src/model'

test('ricerca, preferiti, pannelli e indicatori da smartphone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByText('Esplora la demo').click()
  await page.getByRole('button', { name: 'Personalizza' }).click()
  await page.getByLabel('Risparmio e titoli').uncheck()
  await page.getByRole('button', { name: 'Fine', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Risparmio e titoli' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Altro', exact: true }).click()
  const nav = page.getByRole('navigation')
  await nav.getByRole('button', { name: 'Investimenti', exact: true }).click()
  await expect(page.locator('[data-page=investments]')).toBeHidden()
  await page.getByRole('button', { name: 'Aggiungi preferito' }).click()
  await page.getByRole('button', { name: 'Altro', exact: true }).click()
  await expect(nav.getByText('Preferiti', { exact: true })).toBeVisible()
  await page.getByLabel('Cerca in Cashflow').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('Indicatori')
  await dialog.getByRole('button', { name: /^Indicatori/ }).click()
  await page.getByLabel('Inflazione annua ipotizzata (%)').fill('2,5')
  await expect(page.getByRole('heading', { name: 'Destinazione delle entrate' })).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.keyboard.press('Control+k')
  await dialog.getByRole('searchbox').fill('SWDA')
  await dialog.getByText(/iShares/).click()
  await expect(page).toHaveURL(/#instruments$/)
})
test('anteprima e recupero singolo da una revisione', async ({ page }) => {
  const d = demo(today().slice(0, 7))
  const old = { ...d, goals: [] }
  let saved = false
  await page.route('**/api', (route) => {
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON().data.goals).toEqual(d.goals)
      saved = true
    }
    return route.fulfill({ json: { version: 2, data: saved ? d : old } })
  })
  await page.route('**/api/maintenance', (route) =>
    route.fulfill({
      json: {
        version: 'test',
        commit: 'local',
        channel: 'Locale',
        keep: 30,
        lastCheck: new Date().toISOString(),
        issue: '',
        files: [],
        history: [{ version: 1, created: new Date().toISOString(), sections: ['Obiettivi'], trash: 1 }],
      },
    }),
  )
  await page.route('**/api/maintenance/1', (route) => route.fulfill({ json: d }))
  await page.goto('/#maintenance')
  await page.getByRole('button', { name: 'Cestino' }).click()
  await page.getByRole('button', { name: 'Anteprima versione precedente' }).click()
  await expect(page.getByText(/Viaggio in Giappone/)).toBeVisible()
  expect(saved).toBe(false)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Recupera', exact: true }).click()
  await expect(page.getByText('Ripristino completato.')).toBeVisible()
  expect(saved).toBe(true)
})
