import { expect, type Page } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import type { Move } from '../src/types'

const date = '2026-08-15'
const food: Move = {
  id: 'food',
  name: 'Mercato',
  start: '2026-08-04',
  account: 'a',
  value: -2000,
  category: 'Alimentari',
}
function sample(...moves: Move[]) {
  const d = blank()
  const start = '2026-08-01'
  d.accounts = [
    { id: 'a', name: 'Corrente', start, value: 100000 },
    { id: 'b', name: 'Riserva', start, value: 0 },
  ]
  d.moves = moves
  return d
}
const section = (page: Page, name: string) =>
  page.getByRole('dialog').locator('details').filter({ has: page.locator('summary', { hasText: name }) })
const edit = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Modifica ' + name }).click()
  return page.getByRole('dialog')
}

test('spesa rapida con sezioni chiuse e focus sull’importo', async ({ page, archive }) => {
  await archive.write(sample())
  await visit(page, archive, 'moves', date)
  await page.getByRole('button', { name: 'Nuovo movimento' }).first().click()
  const form = page.getByRole('dialog')
  await expect(form.getByLabel('Importo (€)')).toBeFocused()
  for (const name of ['Ricorrenza', 'Contabilizzazione e date', 'Dettagli'])
    await expect(section(page, name)).not.toHaveAttribute('open')
  await page.keyboard.type('4,50')
  await form.getByLabel('Descrizione').fill('Caffè')
  await form.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.moves[0]).toMatchObject({
    name: 'Caffè',
    value: -450,
    kind: 'expense',
    status: 'confirmed',
    cost: 'variable',
    start: date,
    account: 'a',
  })
})

test('le sezioni si aprono se contengono valori e salvare senza modifiche li conserva', async ({
  page,
  archive,
}) => {
  const rich: Move = {
    ...food,
    kind: 'expense',
    status: 'confirmed',
    cost: 'fixed',
    tags: ['casa', 'medico'],
    notes: 'Promemoria',
    posting: { date: '2026-08-06', origin: 'manual' },
    valueDate: '2026-08-07',
    estimated: true,
  }
  await archive.write(sample(rich, { ...food, id: 'plain', name: 'Pane' }))
  await visit(page, archive, 'moves', date)
  let form = await edit(page, 'Mercato')
  await expect(section(page, 'Contabilizzazione e date')).toHaveAttribute('open')
  await expect(section(page, 'Contabilizzazione e date').locator('summary')).toContainText(
    'Contabilizzato · contabile 06/08/2026 · valuta 07/08/2026 · importo stimato',
  )
  await expect(section(page, 'Dettagli').locator('summary')).toContainText('Fissa · 2 tag · nota')
  await form.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.moves[0]).toEqual(rich)
  form = await edit(page, 'Pane')
  await expect(section(page, 'Contabilizzazione e date')).not.toHaveAttribute('open')
})

test('un errore in una sezione chiusa la apre e porta al campo', async ({ page, archive }) => {
  await archive.write(sample({ ...food, posting: { date: '2026-08-06', origin: 'manual' } }))
  await visit(page, archive, 'moves', date)
  const form = await edit(page, 'Mercato')
  const timing = section(page, 'Contabilizzazione e date')
  await timing.locator('summary').click()
  await expect(timing).not.toHaveAttribute('open')
  // La data contabile precede ora la nuova data dell’operazione.
  await form.getByLabel('Data', { exact: true }).fill('2026-08-10')
  await form.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(timing).toHaveAttribute('open')
  await expect(form.getByLabel('Data contabile')).toBeFocused()
  expect((await archive.read()).version).toBe(1)
  await form.getByLabel('Data contabile').fill('2026-08-11')
  await form.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.moves[0]).toMatchObject({
    start: '2026-08-10',
    posting: { date: '2026-08-11' },
  })
})

test('tipi secondari, tastiera e rettifica negativa', async ({ page, archive }) => {
  await archive.write(sample())
  await visit(page, archive, 'moves', date)
  await page.getByRole('button', { name: 'Nuovo movimento' }).first().click()
  const form = page.getByRole('dialog')
  await form.getByRole('radio', { name: 'Uscita' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(form.getByRole('radio', { name: 'Entrata' })).toBeChecked()
  await form.getByLabel('Altri tipi').selectOption('adjustment')
  await expect(form.getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(form.getByLabel('Categoria', { exact: true })).toHaveCount(0)
  await form.getByLabel('Importo (€)').fill('-12')
  await form.getByLabel('Descrizione').fill('Differenza')
  await form.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.moves[0]).toMatchObject({ kind: 'adjustment', value: -1200 })
})

for (const [width, height] of [
  [360, 780],
  [390, 844],
])
  test.describe('telefono ' + width, () => {
    test.use({ isMobile: true, hasTouch: true, viewport: { width, height } })
    test('campi principali, testo al 200% e bozza in una sezione chiusa', async ({ page, archive }) => {
      await archive.write(sample())
      await visit(page, archive, 'home', date)
      await page.getByRole('button', { name: 'Nuovo movimento' }).tap()
      const form = page.getByRole('dialog')
      for (const c of await form.locator('.move-kind :is(label, select)').all()) {
        const box = (await c.boundingBox())!
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      }
      await expect(form.getByLabel('Data', { exact: true })).toBeInViewport()
      const details = section(page, 'Dettagli')
      await details.locator('summary').tap()
      await form.getByLabel('Note').fill('Bozza')
      await details.locator('summary').tap()
      await expect(details.locator('summary')).toContainText('nota')
      page.once('dialog', (d) => d.dismiss())
      await page.goBack()
      await expect(form).toBeVisible()
      await expect(form.getByText('Modifiche non salvate')).toBeVisible()
      await page.evaluate(() => {
        const sizes = [...document.querySelectorAll<HTMLElement>('.modal, .modal *')].map(
          (e) => [e, parseFloat(getComputedStyle(e).fontSize)] as const,
        )
        for (const [e, size] of sizes) e.style.fontSize = size * 2 + 'px'
      })
      expect(await form.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
    })
  })
