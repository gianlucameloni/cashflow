import { expect, type Page } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import { demo } from '../src/demo'

const date = '2026-08-15'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const mobile = { isMobile: true, hasTouch: true, timezoneId: 'Europe/Rome', reducedMotion: 'reduce' } as const
test.use({ ...mobile, viewport: { width: 384, height: 832 } })

function sample() {
  const d = blank()
  d.accounts = [{ id: 'a', name: 'Corrente', start: '2026-08-01', value: 100000 }]
  d.moves = [
    { id: 'food', name: 'Mercato', start: '2026-08-04', account: 'a', value: -12120, category: 'Alimentari' },
  ]
  return d
}

for (const [model, width, height] of [
  ['S24', 360, 780],
  ['S24 Ultra', 384, 832],
  ['Pixel 11', 412, 924],
  ['Pixel 11 Pro', 412, 915],
  ['Pixel 11 Pro XL', 448, 997],
] as const) {
  test(model + ' · barra touch, calendario di sei settimane, testo al 200%', async ({ page, archive }) => {
    await page.setViewportSize({ width, height })
    await archive.write(sample())
    await visit(page, archive, 'home', date)
    if (width === 412) await btn(page, 'Cambia tema').tap()
    const bar = page.getByRole('group', { name: 'Accesso rapido' })
    await expect(bar).toBeInViewport({ ratio: 1 })
    for (const control of await bar.getByRole('button').all()) {
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    await bar.getByText('Calendario').tap()
    const day = page.getByLabel('2026-08-04')
    await day.tap()
    await expect(day).toHaveAttribute('aria-pressed', 'true')
    await expect(day).toHaveAccessibleDescription('Uscite nette')
    const panel = page.locator('.calendar section')
    await expect(panel.getByRole('heading')).toBeInViewport()
    const balance = panel.locator('.between').filter({ hasText: 'Corrente' }).filter({ hasText: '878,80' })
    await expect(balance).toBeInViewport({ ratio: 1 })
    expect((await balance.boundingBox())!.y).toBeLessThan((await bar.boundingBox())!.y)
    await btn(page, 'Torna al mese').tap()
    await expect(day).toBeFocused()
    await bar.getByText('Movimenti').tap()
    const select = page.getByLabel(/Seleziona Mercato/)
    const target = await select.locator('..').boundingBox()
    expect(Math.min(target!.width, target!.height)).toBeGreaterThanOrEqual(44)
    await select.tap()
    await expect(select).toBeChecked()
    await bar.getByText('Dashboard').tap()
    await expect(page.locator('.kpi')).toHaveCount(4)
    await page.evaluate(() => {
      const sizes = [...document.querySelectorAll<HTMLElement>('body *')].map(
        (e) => [e, parseFloat(getComputedStyle(e).fontSize)] as const,
      )
      for (const [el, px] of sizes) el.style.fontSize = px * 2 + 'px'
    })
    expect(
      await page.locator('.kpi').evaluateAll((cards) =>
        cards.every((card) => {
          const box = card.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(card.querySelector('.amount')!)
          const text = range.getBoundingClientRect()
          return text.left >= box.left && text.right <= box.right && text.bottom <= box.bottom
        }),
      ),
    ).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}

test('Indietro chiude il menu, protegge la bozza e restituisce il focus alla riga', async ({
  archive,
  page,
}) => {
  await archive.write(sample())
  await visit(page, archive, 'home', date)
  await btn(page, 'Altro').tap()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('navigation')).toBeHidden()
  await btn(page, 'Altro').tap()
  await page.locator('[data-page=moves]').tap()
  const edit = btn(page, 'Modifica Mercato')
  await edit.tap()
  const field = page.getByLabel('Importo (€)')
  await field.fill('115,25')
  page.once('dialog', (d) => d.dismiss())
  await page.goBack()
  await expect(field).toHaveValue('115,25')
  await expect(page).toHaveURL(/#moves$/)
  page.once('dialog', (d) => d.accept())
  await page.goBack()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(edit).toBeFocused()
  expect((await archive.read()).version).toBe(1)
  await btn(page, 'Nuovo movimento').tap()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page).toHaveURL(/#moves$/)
  await page.goBack()
  await expect(page).toHaveURL(/#home$/)
})

test('importi riservati dopo ricarica, verifica esplicita e salvataggio singolo', async ({
  archive,
  page,
}) => {
  await archive.write(sample())
  await visit(page, archive, 'accounts', date)
  await btn(page, 'Nascondi importi').tap()
  await page.reload()
  await expect(page.locator('.fin-money')).toHaveCSS('filter', /blur/)
  await btn(page, 'Nuovo movimento').tap()
  const dialog = page.getByRole('dialog')
  const field = dialog.getByLabel('Importo (€)')
  await field.fill('199,99')
  await expect(field).toHaveCSS('filter', /blur/)
  await dialog.getByRole('button', { name: 'Mostra valore per 10 secondi' }).first().tap()
  await expect(field).toHaveCSS('filter', 'none')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(field).toHaveCSS('filter', /blur/)
  await dialog.getByRole('button', { name: 'Mostra valore per 10 secondi' }).first().tap()
  await expect(field).toHaveCSS('filter', 'none')
  await expect(page.locator('.fin-money')).toHaveCSS('filter', /blur/)
  await dialog.getByLabel('Descrizione').fill('Spesa in viaggio')
  await expect(field).toHaveCSS('filter', /blur/)
  page.once('dialog', (d) => d.dismiss())
  await btn(page, 'Salva movimento').tap()
  expect((await archive.read()).version).toBe(1)
  const messages: string[] = []
  page.on('dialog', async (d) => {
    messages.push(d.message())
    await d.accept()
  })
  await btn(page, 'Salva movimento').tap()
  await expect(dialog).toBeHidden()
  expect(messages).toHaveLength(2)
  expect(messages[0]).not.toContain('199,99')
  expect(messages[1]).toContain('-199,99')
  expect((await archive.read()).data.moves.map((m) => m.value)).toEqual([-12120, -19999])
})

test('rete interrotta: errore nel modulo e nuovo tentativo senza duplicati', async ({
  archive,
  page,
  context,
}) => {
  await archive.write(sample())
  await visit(page, archive, 'accounts', date)
  await btn(page, 'Nuovo movimento').tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Importo (€)').fill('24,90')
  await dialog.getByLabel('Descrizione').fill('Spesa settimanale')
  await context.setOffline(true)
  await btn(page, 'Salva movimento').tap()
  const error = dialog.getByRole('alert')
  await expect(error).toContainText('Archivio non raggiungibile')
  await expect(error).toBeInViewport()
  await expect(dialog.getByLabel('Importo (€)')).toHaveValue('24,90')
  await context.setOffline(false)
  await btn(page, 'Salva movimento').tap()
  await expect(dialog).toBeHidden()
  expect((await archive.read()).data.moves.map((m) => m.value)).toEqual([-12120, -2490])
})

test('svincolo con altezza ridotta: verifica economica, annullamento e conferma', async ({
  archive,
  page,
}) => {
  await archive.write(demo('2026-08'))
  await visit(page, archive, 'home', date)
  await btn(page, 'Altro').tap()
  await btn(page, 'I miei vincoli').tap()
  await btn(page, 'Simula svincolo').tap()
  await page.getByLabel('Capitale da svincolare').fill('400')
  await page.setViewportSize({ width: 384, height: 420 })
  const save = btn(page, 'Registra svincolo')
  let summary = ''
  page.once('dialog', async (d) => {
    summary = d.message()
    await d.dismiss()
  })
  await save.tap()
  for (const text of ['Fondo riserva', '400,00', '30/08/2026', '-5,10', 'banca'])
    expect(summary).toContain(text)
  expect(summary).toMatch(/3[.]?600,00/)
  expect((await archive.read()).version).toBe(1)
  await page.setViewportSize({ width: 832, height: 384 })
  page.once('dialog', (d) => d.accept())
  await save.tap()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await archive.read()).data.locks![0].exits).toEqual([{ date, value: 40000 }])
})

test('Indietro nella ricerca torna al menu prima della pagina', async ({ archive, page }) => {
  await archive.write(sample())
  await visit(page, archive, 'accounts', date)
  await btn(page, 'Altro').tap()
  await btn(page, 'Cerca in Cashflow').tap()
  await page.getByRole('searchbox').fill('Carta')
  await page.goBack()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('navigation')).toBeHidden()
  await expect(page).toHaveURL(/#accounts$/)
})

test('la barra non copre le azioni della situazione iniziale', async ({ archive, page }) => {
  await visit(page, archive, 'baseline', date)
  const actions = page.locator('.cf-opening-actions')
  await expect(actions).toBeVisible()
  const bar = page.getByRole('group', { name: 'Accesso rapido' })
  await expect(btn(page, 'Nuovo movimento')).toBeDisabled()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const box = (await actions.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual((await bar.boundingBox())!.y + 1)
})
