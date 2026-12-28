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
  await expect(dialog.getByText('Modifiche non salvate')).toBeInViewport()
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
  await btn(page, 'Conti e carte').tap()
  await page.getByRole('combobox', { name: 'Conti e carte', exact: true }).selectOption('locks')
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
  await expect(page.getByRole('searchbox')).toBeHidden()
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

test('la modifica vale solo per la selezione corrente e mostra la conferma futura', async ({
  archive,
  page,
}) => {
  const data = sample()
  data.accounts.push({ ...data.accounts[0], id: 'b', name: 'Riserva' })
  const food = data.moves[0]
  data.moves.push(
    { ...food, id: 'light', name: 'Luce', start: '2026-08-20', status: 'planned' },
    { ...food, id: 'transfer', name: 'Giroconto', kind: 'transfer', to: 'b', category: '' },
  )
  await archive.write(data)
  await visit(page, archive, 'moves', date)
  const edit = btn(page, 'Modifica…')
  const category = page.getByLabel('Cambia categoria')
  const state = page.getByLabel('Cambia stato')
  const apply = btn(page, 'Applica a 1 movimento')
  await page.getByLabel(/Seleziona Mercato/).tap()
  await edit.tap()
  await category.selectOption('Svago')
  await state.selectOption('cancelled')
  await btn(page, 'Chiudi').tap()
  await btn(page, 'Deseleziona').tap()
  await page.getByRole('button', { name: /In arrivo e stime \(1\)/ }).tap()
  await page.getByLabel(/Seleziona Luce/).tap()
  const transfer = page.getByLabel(/Seleziona Giroconto/)
  await transfer.tap()
  await edit.tap()
  await expect(category).toBeDisabled()
  await expect(state).toHaveValue('')
  await btn(page, 'Chiudi').tap()
  await transfer.tap()
  await edit.tap()
  await expect(category).toHaveValue('')
  await expect(apply).toBeDisabled()
  await state.selectOption('confirmed')
  await apply.tap()
  await expect(page.getByRole('dialog')).toBeHidden()
  const row = page.locator('.fin-ledger').filter({ hasText: 'Luce' })
  await expect(row).toContainText('Confermato')
  await expect(row).toContainText('In previsione')
  const saved = await archive.read()
  expect(saved.version).toBe(2)
  expect(saved.data.moves).toEqual([food, { ...data.moves[1], status: 'confirmed' }, data.moves[2]])
})

test('Altro si chiude con Escape e la ricerca raggiunge il conto scelto', async ({ archive, page }) => {
  const data = sample()
  for (let i = 1; i <= 11; i++)
    data.accounts.push({ ...data.accounts[0], id: 'b' + i, name: 'Deposito ' + i })
  await archive.write(data)
  await visit(page, archive, 'home', date)
  const more = btn(page, 'Altro')
  await more.tap()
  const menu = page.getByRole('dialog', { name: 'Altre sezioni' })
  await expect(menu).toBeVisible()
  expect(await menu.evaluate((e) => e.getBoundingClientRect().bottom)).toBeCloseTo(832, 0)
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await more.tap()
  await btn(page, 'Cerca in Cashflow').tap()
  await page.getByRole('searchbox').fill('Deposito 11')
  await page.getByRole('button', { name: /Deposito 11/ }).tap()
  const target = page.locator('.fin-bank-grid section').filter({ hasText: 'Deposito 11' })
  await expect(target).toBeInViewport()
  await expect(target).toBeFocused()
})

test('S24 · le azioni restano raggiungibili oltre le prime righe', async ({ archive, page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const data = sample()
  data.moves = Array.from({ length: 105 }, (_, i) => ({ ...data.moves[0], id: 'm' + i, name: 'Spesa ' + i }))
  await archive.write(data)
  await visit(page, archive, 'moves', date)
  await expect(page.getByLabel('Seleziona i 100 caricati su 105')).toBeVisible()
  await page.getByLabel(/Seleziona Spesa 85 /).tap()
  const edit = btn(page, 'Modifica…')
  const clear = btn(page, 'Deseleziona')
  await expect(edit).toBeInViewport({ ratio: 1 })
  expect((await edit.boundingBox())!.y).toBe((await clear.boundingBox())!.y)
  await clear.tap()
  await expect(edit).toBeHidden()
  await page.getByLabel('Seleziona i 100 caricati su 105').tap()
  await expect(page.getByText('100 selezionati')).toBeInViewport()
  await page.getByLabel('Cerca movimenti').fill('Spesa 85')
  await expect(edit).toBeHidden()
  expect((await archive.read()).version).toBe(1)
})

test('liquidità presso il broker senza altri conti, riuso senza duplicazioni', async ({ archive, page }) => {
  await visit(page, archive, 'investments', date)
  await btn(page, 'Crea portafoglio').tap()
  const dialog = page.getByRole('dialog')
  const add = btn(page, 'Nuovo portafoglio')
  await add.tap()
  await expect(dialog.getByLabel('Dove si trova')).toHaveValue('broker')
  await dialog.getByLabel('Saldo iniziale del broker').fill('500,25')
  await btn(page, 'Annulla').tap()
  expect((await archive.read()).data.accounts).toHaveLength(0)
  await add.tap()
  await dialog.getByLabel('Broker (facoltativo)').fill('Broker di prova')
  await btn(page, 'Usa Directa').tap()
  await dialog.getByLabel('Saldo iniziale del broker').fill('-1')
  await btn(page, 'Salva').tap()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByLabel('Saldo iniziale del broker').fill('500,25')
  await btn(page, 'Salva').tap()
  await expect(dialog).toBeHidden()
  const first = await archive.read()
  expect(first.version).toBe(1)
  expect(first.data.accounts[0]).toMatchObject({
    name: 'Directa',
    kind: 'broker',
    start: date,
    value: 50025,
    color: '#111625',
    bank: 'Broker di prova',
  })
  await add.tap()
  await dialog.getByLabel('Nome', { exact: true }).fill('Secondo')
  await expect(dialog.getByRole('combobox', { name: 'Conto broker', exact: true })).toHaveValue(
    first.data.accounts[0].id,
  )
  await expect(btn(page, 'Colori dei marchi')).toHaveCount(0)
  await btn(page, 'Salva').tap()
  await expect(dialog).toBeHidden()
  const { data } = await archive.read()
  expect(data.accounts).toHaveLength(1)
  expect(data.invest?.portfolios.map((p) => p.account)).toEqual([data.accounts[0].id, data.accounts[0].id])
  await page.goto(archive.url + '/#investments')
  await expect(page.locator('.fin-between').filter({ hasText: 'Totale portafogli' })).toContainText('500,25')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(384)
})

test('primo addebito aggiornato finché non viene scelta una data manuale', async ({ archive, page }) => {
  await archive.write(sample())
  await visit(page, archive, 'cards', date)
  await btn(page, 'Nuova carta').tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome', { exact: true }).fill('Carta')
  const due = dialog.getByLabel('Primo addebito previsto')
  await expect(due).toHaveCount(0)
  const openCycle = dialog.getByLabel('Estratto ancora aperto')
  await expect(openCycle).toBeChecked()
  await expect(dialog.getByLabel('Imposta di bollo sull’estratto conto')).not.toBeChecked()
  await expect(dialog).toContainText('Chiusura del primo estratto il 31/08/2026')
  await dialog.getByLabel('Debito iniziale (€)').fill('500')
  await expect(openCycle).toBeChecked()
  await expect(due).toHaveValue('2026-09-15')
  await dialog.getByLabel('Giorno di chiusura').fill('15')
  await expect(openCycle).not.toBeChecked()
  await dialog.getByLabel('Giorno di chiusura').fill('31')
  await expect(openCycle).toBeChecked()
  await openCycle.uncheck()
  await expect(due).toHaveValue('2026-08-15')
  const pay = dialog.getByLabel('Giorno di addebito')
  await pay.fill('12')
  await expect(due).toHaveValue('2026-09-12')
  await due.fill('2026-09-18')
  await pay.fill('14')
  await expect(due).toHaveValue('2026-09-18')
  await dialog.getByRole('button', { name: /Usa la data proposta/ }).tap()
  await expect(due).toHaveValue('2026-09-14')
  await btn(page, 'Salva carta').tap()
  await expect(dialog).toBeHidden()
  expect((await archive.read()).data.cards[0]).toMatchObject({ openingDebt: 50000, openingDue: '2026-09-14' })
})

test('contabilizzazione del weekend, verifica automatica e ritorno in attesa senza riavviare il timer', async ({
  archive,
  page,
}) => {
  const data = sample()
  data.moves = []
  await archive.write(data)
  await visit(page, archive, 'booking', '2026-08-14')
  await page.getByLabel('Uscite e giroconti').selectOption('pending')
  await page.getByLabel('Contabilizza automaticamente').check()
  await page.getByLabel('Conteggio').selectOption('week')
  await page.getByLabel('Avvisa dopo').fill('1')
  await expect(page.getByText('Modifiche non salvate')).toBeVisible()
  await btn(page, 'Salva preferenze').tap()
  await expect(page.getByText('Preferenze salvate.')).toBeVisible()
  await expect(page.getByText('Modifiche non salvate')).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(384)
  await btn(page, 'Nuovo movimento').tap()
  const modal = page.getByRole('dialog')
  const state = modal.getByRole('combobox', { name: 'Stato', exact: true })
  const save = async () => {
    await btn(page, 'Salva movimento').tap()
    await expect(modal).toBeHidden()
  }
  await expect(state).toHaveValue('pending')
  await expect(modal.getByText(/automatica il 18\/08/)).toBeVisible()
  await modal.getByLabel('Descrizione').fill('Benzina')
  await modal.getByLabel('Importo (€)').fill('120')
  await save()
  await btn(page, 'Dashboard').tap()
  await expect(page.getByText('880,00 €').first()).toBeVisible()
  await btn(page, '1 operazione in attesa').tap()
  await expect(page.locator('.fin-ledger')).toContainText('In attesa')
  await page.clock.setFixedTime(new Date('2026-08-18T12:00Z'))
  await page.reload()
  const row = page.locator('.fin-ledger')
  await expect(row).toContainText('Contabilizzato')
  await btn(page, 'Modifica Benzina').tap()
  await expect(state).toHaveValue('confirmed')
  await state.selectOption('pending')
  await expect(modal.getByRole('combobox', { name: 'Contabilizzazione', exact: true })).toHaveValue('manual')
  await save()
  await page.reload()
  await expect(row).toContainText('In attesa')
  await btn(page, 'Modifica Benzina').tap()
  await expect(modal.getByRole('combobox', { name: 'Contabilizzazione', exact: true })).toHaveValue('manual')
  await state.selectOption('confirmed')
  await save()
  expect((await archive.read()).data.moves[0]).toMatchObject({
    status: 'confirmed',
    posting: { date: '2026-08-18', origin: 'manual' },
  })
})

test('personalizzazione per conto e giroconto con due date', async ({ archive, page }) => {
  const d = sample()
  d.accounts.push({ ...d.accounts[0], id: 'b', name: 'Riserva', value: 0 })
  await archive.write(d)
  await visit(page, archive, 'booking', date)
  await page.getByRole('combobox', { name: 'Tutto il resto', exact: true }).selectOption('b')
  await page.getByLabel('Regole per').selectOption('b')
  await page.getByLabel('Personalizza per questo').check()
  await page.getByLabel('Uscite e giroconti').selectOption('pending')
  await btn(page, 'Salva preferenze').tap()
  await expect(page.getByText('Preferenze salvate.')).toBeVisible()
  await btn(page, 'Nuovo movimento').tap()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Conto o carta')).toHaveValue('b')
  await expect(dlg.getByRole('combobox', { name: 'Stato', exact: true })).toHaveValue('pending')
  await dlg.getByRole('radio', { name: 'Giroconto' }).check()
  await dlg.getByRole('combobox', { name: 'Da', exact: true }).selectOption('a')
  await expect(dlg.getByRole('combobox', { name: 'Stato', exact: true })).toHaveValue('confirmed')
  await dlg.getByRole('combobox', { name: 'A', exact: true }).selectOption('b')
  await dlg.getByLabel('Importo (€)').fill('100')
  await dlg.getByLabel('Descrizione').fill('Versamento')
  await dlg.getByLabel('Data accredito').fill('2026-08-17')
  await btn(page, 'Salva movimento').tap()
  await expect(dlg).toBeHidden()
  await btn(page, 'Dashboard').tap()
  await expect(page.getByText('In transito', { exact: false }).first()).toBeVisible()
  await btn(page, 'Movimenti').tap()
  await expect(page.locator('.fin-ledger').filter({ hasText: 'Versamento' })).toContainText(
    'In transito fino al 17/08/2026',
  )
})

test('conto con nome lungo, modifica delle caratteristiche e ricarica', async ({ page, archive }) => {
  const d = sample()
  const name = 'Conto per le spese della casa e le utenze domestiche'
  d.accounts[0].name = name
  await archive.write(d)
  await visit(page, archive, 'accounts', date)
  const edit = btn(page, 'Modifica ' + name)
  await expect(edit).toBeInViewport({ ratio: 1 })
  await edit.tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Vincoli').tap()
  await btn(page, 'Salva conto').tap()
  await expect(btn(page, 'Vincoli')).toBeVisible()
  await page.reload()
  await expect(btn(page, 'Vincoli')).toBeVisible()
  await expect(btn(page, 'Tassi e costi')).toHaveCount(0)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expect(edit).toBeInViewport({ ratio: 1 })
  await edit.tap()
  await expect(dialog.getByLabel('Vincoli')).toBeChecked()
})

test('il patrimonio distingue capitale vincolato e libero sul singolo conto', async ({ page, archive }) => {
  const d = blank()
  d.accounts = [{ id: 'deposit', name: 'Riserva', start: '2026-08-01', value: 105000 }]
  d.locks = [
    {
      id: 'term',
      account: 'deposit',
      name: 'Vincolo di prova',
      value: 100000,
      rate: 3,
      tax: 26,
      basis: 365,
      start: '2026-01-01',
      end: '2027-01-01',
      interval: 0,
      notice: 0,
      release: 'partial',
      paid: 'keep',
      pending: 'keep',
      opening: { date: '2026-08-01' },
    },
  ]
  await archive.write(d)
  await visit(page, archive, 'wealth', date)
  const panel = page.locator('section').filter({ hasText: 'Conti e carte' })
  const split = panel.locator('.account-breakdown')
  await expect(panel).toContainText(/1[.]?050,00/)
  await expect(split).toContainText(/1[.]?000,00/)
  await expect(split).toContainText('50,00')
  await split.getByRole('button', { name: 'Guida · Saldo di Riserva' }).tap()
  await expect(split.getByRole('tooltip')).toBeInViewport({ ratio: 1 })
})

test('suggerimenti di movimento, selezione touch, ricerca da tastiera e categorie libere', async ({
  archive,
  page,
}) => {
  const d = sample()
  d.moves[0].merchant = 'Bottega di prova'
  await archive.write(d)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await visit(page, archive, 'accounts', date)
  await btn(page, 'Movimento').first().tap()
  const form = page.getByRole('dialog')
  await form.getByLabel('Importo (€)').fill('10')
  await form.getByLabel('Descrizione').fill('Cena di prova')
  const category = form.getByLabel('Categoria', { exact: true })
  const menu = form.getByRole('listbox')
  await category.tap()
  await expect(menu).toBeVisible()
  expect(Math.abs((await category.boundingBox())!.width - (await menu.boundingBox())!.width)).toBeLessThan(2)
  await menu.getByRole('option', { name: 'Casa' }).tap()
  await expect(category).toHaveValue('Casa')
  await category.tap()
  await expect(menu.getByRole('option', { selected: true })).toHaveText('Casa')
  await category.press('Escape')
  await expect(menu).toBeHidden()
  await expect(form).toBeVisible()
  await category.fill('imenta')
  await expect(menu.getByRole('option')).toHaveText(['Alimentari'])
  await category.press('ArrowDown')
  await category.press('Enter')
  await expect(category).toHaveValue('Alimentari')
  const merchant = form.getByLabel('Esercente o beneficiario')
  await merchant.tap()
  await menu.getByRole('option', { name: 'Bottega di prova' }).tap()
  await expect(merchant).toHaveValue('Bottega di prova')
  await form.getByRole('button', { name: 'Dividi tra categorie' }).tap()
  const second = form.getByLabel('Categoria 2')
  await second.tap()
  await menu.getByRole('option', { name: 'Casa' }).tap()
  await expect(second).toHaveValue('Casa')
  await second.fill('Spese condivise')
  await expect(menu).toBeHidden()
  await form.getByLabel('Quota (€)').first().fill('6')
  await form.getByLabel('Quota (€)').last().fill('4')
  await btn(page, 'Salva movimento').tap()
  await expect(form).toBeHidden()
  const stored = (await archive.read()).data.moves.find((m) => m.name === 'Cena di prova')
  expect(stored).toMatchObject({
    merchant: 'Bottega di prova',
    value: -1000,
    splits: [
      { category: 'Alimentari', value: -600 },
      { category: 'Spese condivise', value: -400 },
    ],
  })
  expect(errors).toEqual([])
})
