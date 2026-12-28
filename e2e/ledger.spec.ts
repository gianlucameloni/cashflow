import { expect, type Page } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'
import { closing } from '../src/closing'

const start = '2026-01-01'
const account = { id: 'bank', name: 'Corrente', start, value: 100000 }
const groceries = {
  id: 'food',
  name: 'Alimentari',
  category: 'Alimentari',
  account: 'bank',
  start,
  value: -2000,
}
const initial = () => ({
  ...blank(),
  accounts: [account],
  budgets: [{ id: 'limit', category: 'Alimentari', month: '2026-01', value: 10000 }],
})
test.use({ timezoneId: 'Europe/Rome', hasTouch: true })

async function spend(page: Page, name: string, amount: string, status = 200) {
  await page.getByRole('button', { name: 'Movimento', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Descrizione').fill(name)
  await dialog.getByLabel('Importo (€)').fill(amount)
  await dialog.getByLabel('Categoria', { exact: true }).fill('Alimentari')
  const response = page.waitForResponse((r) => r.request().method() === 'PUT')
  await dialog.getByRole('button', { name: 'Salva movimento' }).click()
  expect((await response).status()).toBe(status)
  if (status === 200) await expect(dialog).toBeHidden()
}

test('due schede: il conflitto non sovrascrive la spesa, il nuovo tentativo la aggiunge una volta', async ({
  archive,
  page,
  context,
}) => {
  await archive.write(initial())
  const other = await context.newPage()
  for (const tab of [page, other]) await visit(tab, archive, 'accounts')
  await spend(page, 'Pane', '20')
  await spend(other, 'Frutta', '30', 409)
  await expect(
    other
      .getByRole('dialog')
      .getByRole('alert')
      .filter({ hasText: /Dati modificati in un’altra scheda/ }),
  ).toBeVisible()
  expect((await archive.read()).version).toBe(2)
  await other.reload()
  await expect(other.getByText(/980,00/).first()).toBeVisible()
  await spend(other, 'Frutta', '30')
  await page.reload()
  await expect(page.getByText(/950,00/).first()).toBeVisible()
  const { data, version } = await archive.read()
  expect(version).toBe(3)
  expect(data.moves.map((m) => m.name).sort()).toEqual(['Frutta', 'Pane'])
  expect(closing(data, '2026-01')).toMatchObject({ net: 95000, spending: 5000 })
  await page.goto(archive.url + '/#budget')
  await expect(page.getByText(/Residuo 50,00/)).toBeVisible()
})

test('backup scaricato, file non valido, riavvio e recupero integrale', async ({ archive, page }) => {
  await archive.write({ ...initial(), moves: [groceries] })
  await visit(page, archive, 'settings')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Backup JSON', exact: true }).click()
  const file = await (await download).path()
  const original = await archive.read()
  await archive.write({ ...original.data, moves: [groceries, { ...groceries, id: 'fruit', value: -3000 }] })
  await page.reload()
  const before = await archive.read()
  const upload = page.getByLabel('Ripristina backup JSON')
  await upload.setInputFiles({ name: 'errore.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await expect(page.getByText('Backup non valido.')).toBeVisible()
  await archive.restart()
  expect(await archive.read()).toEqual(before)
  page.once('dialog', (d) => d.accept())
  await upload.setInputFiles(file)
  await expect(page.getByText('Backup ripristinato.')).toBeVisible()
  await archive.restart()
  expect(await archive.read()).toMatchObject({ version: before.version + 1, data: original.data })
  await page.goto(archive.url + '/#accounts')
  await expect(page.getByText(/980,00/).first()).toBeVisible()
})

test('deposito: riconcilia la cedola e la ritenuta da telefono e ritrova il saldo', async ({
  archive,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await archive.write({
    ...blank(),
    accounts: [{ ...account, name: 'Deposito', kind: 'deposit', value: 1000000 }],
    locks: [
      {
        id: 'lock',
        account: 'bank',
        name: 'Vincolo gennaio',
        start,
        end: '2026-02-01',
        value: 400000,
        basis: 365,
        rate: 3.65,
        interval: 0,
        tax: 26,
        notice: 0,
        release: 'none',
        paid: 'keep',
        pending: 'keep',
      },
    ],
  })
  await visit(page, archive, 'interest', '2026-02-02')
  const reconcile = page.getByRole('button', { name: 'Abbina liquidazione…', exact: true })
  for (const amount of ['12,40', '3,22']) {
    await reconcile.first().tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel(/effettivo/)).toHaveValue(amount)
    await dialog.getByRole('button', { name: 'Registra liquidazione' }).click()
    await expect(dialog).toBeHidden()
    await page.reload()
  }
  await expect(page.locator('h1')).toHaveText('Interessi')
  await expect(reconcile).toHaveCount(0)
  expect((await archive.read()).data.moves.map((m) => m.value)).toEqual([1240, -322])
  await page.goto(archive.url + '/#accounts')
  await expect(page.locator('.fin-money')).toContainText('10.009,18')
})

test('CSV: abbandona, conferma una sola rata e riconosce il doppione dopo la ricarica', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...initial(),
    moves: [
      {
        ...groceries,
        name: 'Luce',
        category: 'Utenze',
        start: '2028-01-31',
        value: -8000,
        status: 'planned',
        frequency: 'monthly',
        skip: ['2028-01-31'],
      },
    ],
  })
  await visit(page, archive, 'settings', '2028-02-29')
  const file = {
    name: 'utenze.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Data;Descrizione;Importo\n28/02/2028;Luce;-82,50'),
  }
  const input = page.getByLabel('File CSV')
  const action = page.getByLabel('Azione riga 1')
  await input.setInputFiles(file)
  await expect(action).toHaveValue('skip')
  await page.reload()
  expect((await archive.read()).version).toBe(1)
  await input.setInputFiles(file)
  await action.selectOption({ index: 2 })
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Importa 1 movimento' }).click()
  await expect(page.getByText(/Abbinamenti inclusi/)).toBeVisible()
  await page.reload()
  await input.setInputFiles(file)
  await expect(action).toHaveValue('skip')
  await expect(page.getByText(/Possibile duplicato/).first()).toBeVisible()
  const { data, version } = await archive.read()
  expect(version).toBe(2)
  expect(data.moves[0].skip).toEqual(['2028-01-31', '2028-02-29'])
  expect(data.moves).toHaveLength(2)
  await page.goto(archive.url + '/#accounts')
  await expect(page.locator('.fin-money')).toContainText('917,50')
})

test('chiusure successive: rifiuta modifica e ripristino, riapre e consolida di nuovo', async ({
  archive,
  request,
}) => {
  const d = { ...initial(), moves: [groceries, { ...groceries, id: 'fruit', value: -3000 }] }
  const months = ['2026-01', '2026-02']
  await archive.write(d)
  await archive.write({ ...d, closings: months.map((m) => closing(d, m)) })
  const before = await archive.read()
  const corrected = { ...d, moves: [{ ...groceries, value: -2500 }, d.moves[1]] }
  for (const data of [
    { ...before.data, moves: corrected.moves },
    { ...d, moves: [groceries] },
  ]) {
    const response = await request.put(archive.url + '/api', { data: { version: before.version, data } })
    expect(response.status()).toBe(400)
    expect((await response.json()).message).toContain('Storico consolidato')
    expect(await archive.read()).toEqual(before)
  }
  await archive.write({ ...before.data, closings: [] }, '2026-01')
  expect((await archive.read()).data.moves).toEqual(before.data.moves)
  await archive.write(corrected)
  await archive.write({ ...corrected, closings: months.map((m) => closing(corrected, m)) })
  await archive.restart()
  expect((await archive.read()).data.closings).toMatchObject([
    { spending: 5500, net: 94500 },
    { spending: 0, net: 94500 },
  ])
})

test('carta: risale dai due estratti agli acquisti e verifica il residuo in modalità riservata', async ({
  archive,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const purchase = { ...groceries, account: 'card', category: 'Svago' }
  await archive.write({
    ...blank(),
    accounts: [{ ...account, value: 20000, min: 10000 }],
    cards: [{ id: 'card', name: 'Carta', start, account: 'bank', close: 20, pay: 15, limit: 200000 }],
    budgets: [{ id: 'limit', category: 'Svago', month: '2026-01', value: 20000 }],
    moves: [
      { ...purchase, id: 'theatre', start: '2026-01-20', value: -12000, name: 'Teatro' },
      { ...purchase, id: 'cinema', start: '2026-01-21', value: -3000, name: 'Cinema' },
    ],
  })
  await visit(page, archive, 'cards', '2026-01-22')
  await page.getByLabel('Cambia tema').click()
  await page.getByLabel('Nascondi importi').click()
  const dialog = page.getByRole('dialog')
  for (const [date, name, other] of [
    ['20/01/2026', 'Teatro', 'Cinema'],
    ['20/02/2026', 'Cinema', 'Teatro'],
  ]) {
    const button = page.getByRole('button', { name: 'Chiusura ' + date })
    await button.press('Enter')
    await expect(dialog).toContainText(name)
    await expect(dialog).not.toContainText(other)
    await expect(dialog.locator('.amount').first()).toHaveCSS('filter', /blur/)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
  await page.locator('[data-page=budget]').click()
  await expect(page.getByText(/Residuo 50,00/)).toBeVisible()
  await expect(page.locator('.amount').filter({ hasText: 'Residuo' })).toHaveCSS('filter', /blur/)
  await page.getByLabel('Nascondi importi').click()
  await page.getByRole('button', { name: 'Svago', exact: true }).click()
  await expect(dialog).toContainText('Teatro')
  await expect(dialog).toContainText('Cinema')
})

test('il focus torna al pulsante di apertura dopo Escape', async ({ archive, page }) => {
  await archive.write({
    ...initial(),
    cards: [{ id: 'card', name: 'Carta', start, account: 'bank', close: 20, pay: 15, limit: 200000 }],
    moves: [{ ...groceries, account: 'card' }],
  })
  await visit(page, archive, 'cards')
  const button = page.getByRole('button', { name: 'Chiusura 20/01/2026' })
  await button.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(button).toBeFocused({ timeout: 1000 })
})

test('dal primo conto allo scontrino diviso: il dettaglio del budget conserva quote, reso e impegno', async ({
  archive,
  page,
}) => {
  await visit(page, archive, 'accounts', start)
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Nuovo conto', exact: true }).click()
  await dialog.getByLabel('Nome', { exact: true }).fill('Corrente')
  await dialog.getByLabel('Saldo iniziale (€)').fill('1200')
  await dialog.getByRole('button', { name: 'Salva conto' }).click()
  await expect(dialog).toBeHidden()
  const { data } = await archive.read()
  expect(data.moves).toEqual([])
  const item = { ...groceries, account: data.accounts[0].id }
  await archive.write({
    ...data,
    budgets: [{ ...initial().budgets[0], value: 30000 }],
    moves: [
      { ...item, name: 'Reso', start: '2026-01-07', value: 1050, kind: 'refund' },
      { ...item, id: 'later', name: 'Mercato', start: '2026-01-12', value: -4000, status: 'planned' },
    ],
  })
  await page.clock.setFixedTime(new Date('2026-01-08T12:00:00Z'))
  await page.reload()
  await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click()
  await dialog.getByLabel('Descrizione').fill('Spesa settimanale')
  await dialog.getByLabel('Importo (€)').fill('100')
  await dialog.getByLabel('Data', { exact: true }).fill('2026-01-05')
  await dialog.getByRole('button', { name: 'Dividi tra categorie' }).click()
  await dialog.getByLabel('Categoria 1').fill('Alimentari')
  await dialog.getByLabel('Categoria 2').fill('Casa')
  const quotas = dialog.getByLabel('Quota (€)')
  await quotas.first().fill('65,50')
  await quotas.last().fill('34,50')
  await dialog.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(page.locator('.fin-money')).toContainText(/1\.?110,50/)
  await page.goto(archive.url + '/#budget')
  await expect(page.getByText(/Residuo 205,00/)).toBeVisible()
  await page.getByRole('button', { name: 'Alimentari', exact: true }).click()
  for (const [name, amount] of [
    ['Spesa settimanale', '-65,50'],
    ['Reso', '10,50'],
    ['Mercato', '-40,00'],
  ])
    await expect(dialog.locator('.cf-divider').filter({ hasText: name })).toContainText(amount)
  await expect(dialog.getByText('Previsto')).toHaveCount(1)
})

test('modifica ed eliminazione del giroconto aggiornano entrambi i conti anche dopo riavvio', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...blank(),
    accounts: [
      { ...account, value: 20000, min: 10000 },
      { ...account, id: 'reserve', name: 'Riserva', value: 50000 },
    ],
    cards: [{ id: 'card', name: 'Carta', start, account: 'bank', close: 20, pay: 15, limit: 200000 }],
    moves: [
      { ...groceries, id: 'theatre', account: 'card', start: '2026-01-20', value: -12000 },
      { ...groceries, id: 'cinema', account: 'card', start: '2026-01-21', value: -3000 },
      {
        ...groceries,
        id: 'transfer',
        account: 'reserve',
        to: 'bank',
        start: '2026-02-14',
        category: '',
        kind: 'transfer',
        name: 'Copertura',
        value: -6000,
      },
    ],
  })
  await visit(page, archive, 'moves', '2026-02-14')
  const edit = page.getByRole('button', { name: 'Modifica Copertura' })
  const dialog = page.getByRole('dialog')
  async function check(current: number, reserve: number) {
    const { data } = await archive.read()
    expect(closing(data, '2026-03')).toMatchObject({
      net: 55000,
      spending: 0,
      income: 0,
      balances: [
        { id: 'bank', value: current },
        { id: 'reserve', value: reserve },
      ],
    })
  }
  await check(11000, 44000)
  await edit.click()
  await dialog.getByLabel('Importo (€)').fill('40')
  await dialog.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(dialog).toBeHidden()
  await check(9000, 46000)
  await edit.click()
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Elimina' }).click()
  await expect(dialog).toBeHidden()
  await archive.restart()
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Movimenti')
  await expect(edit).toHaveCount(0)
  await check(5000, 50000)
})

test('dal confronto al registro del conto fino alla data selezionata e ritorno', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...initial(),
    accounts: [account, { ...account, id: 'b', name: 'Riserva' }],
    moves: [
      { ...groceries, start: '2026-01-03', account: 'b' },
      { ...groceries, id: 'later', start: '2026-01-18', account: 'b' },
      { ...groceries, id: 'other' },
    ],
  })
  await visit(page, archive, 'reconcile', '2026-02-02')
  await page.getByRole('button', { name: /Riserva/ }).click()
  const date = page.getByLabel('Data dell’estratto')
  const balance = page.getByLabel('Saldo in banca')
  await date.fill('2026-01-14')
  await balance.fill('950')
  await page.getByRole('button', { name: 'Vedi movimenti' }).click()
  await expect(page.getByLabel('Cerca movimenti')).toHaveValue('')
  await expect(page.getByLabel('Conto o carta')).toHaveValue('b')
  await expect(page.locator('.fin-ledger')).toHaveCount(1)
  await expect(page.locator('.fin-ledger')).toContainText('03/01/2026')
  await page.goBack()
  await expect(date).toHaveValue('2026-01-14')
  await expect(balance).toHaveValue('950')
  expect((await archive.read()).version).toBe(1)
})

test('eliminare il lotto misto conserva l’abbinamento mostrato nella conferma', async ({ archive, page }) => {
  await archive.write({ ...initial(), moves: [{ ...groceries, status: 'planned' }] })
  await visit(page, archive, 'settings')
  await page.getByLabel('File CSV').setInputFiles({
    name: 'prova.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Data;Descrizione;Importo\n01/01/2026;Alimentari;-20,50\n02/01/2026;Negozio;-10,00'),
  })
  await page.getByLabel('Azione riga 1').selectOption({ index: 2 })
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Importa 2 movimenti' }).click()
  const remove = page.getByRole('button', { name: 'Elimina 1 movimento aggiunto' })
  await expect(remove).toBeVisible()
  let message = ''
  page.once('dialog', (d) => {
    message = d.message()
    return d.accept()
  })
  await remove.click()
  await expect(remove).toBeHidden()
  expect(message).toContain('Gli abbinamenti restano attivi')
  expect((await archive.read()).data.moves).toEqual([
    expect.objectContaining({ id: 'food', value: -2050, status: 'confirmed' }),
  ])
})

test('CSV di febbraio riconcilia la spesa di gennaio già contabilizzata automaticamente', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...initial(),
    moves: [{ ...groceries, start: '2026-01-30', status: 'pending', posting: { days: 4 } }],
  })
  await visit(page, archive, 'settings', '2026-02-05')
  const file = {
    name: 'febbraio.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Data;Descrizione;Importo\n03/02/2026;Alimentari;-20,00'),
  }
  const input = page.getByLabel('File CSV')
  const action = page.getByLabel('Azione riga 1')
  await input.setInputFiles(file)
  await action.selectOption({ index: 2 })
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Importa 1 movimento' }).click()
  await expect(page.getByText(/Abbinamenti inclusi/)).toBeVisible()
  const { data } = await archive.read()
  expect(data.moves).toHaveLength(1)
  expect(data.moves[0]).toMatchObject({
    start: '2026-01-30',
    posting: { origin: 'bank', date: '2026-02-03' },
  })
  await page.reload()
  await input.setInputFiles(file)
  await expect(action).toHaveValue('skip')
  await expect(page.getByText(/Possibile duplicato/).first()).toBeVisible()
})

test('bollo per carta, guida da tastiera e voce unica nell’estratto', async ({ page, archive }) => {
  const d = initial()
  await archive.write({
    ...d,
    cards: [{ id: 'cc', name: 'Carta uno', start, account: 'bank', pay: 15, close: 31, limit: 100000 }],
    moves: [{ ...groceries, account: 'cc', value: -8000 }],
  })
  await visit(page, archive, 'cards')
  await page.getByLabel('Modifica Carta uno').click()
  const form = page.getByRole('dialog')
  const toggle = form.getByLabel('Imposta di bollo sull’estratto conto')
  await expect(toggle).not.toBeChecked()
  await form.getByRole('button', { name: 'Guida · Bollo della carta' }).press('Enter')
  await expect(form.getByRole('tooltip')).toContainText('77,47')
  await page.keyboard.press('Escape')
  await expect(form.getByRole('tooltip')).toBeHidden()
  await toggle.check()
  await expect(form.getByLabel('Solo oltre (€)')).toHaveValue('77,47')
  await expect(form.getByLabel('Bollo (€)')).toHaveValue('2,00')
  await form.getByText('Salva carta', { exact: true }).click()
  await expect(form).toBeHidden()
  await page.reload()
  await page
    .getByRole('button', { name: /Chiusura / })
    .first()
    .click()
  await expect(form).toContainText('82,00')
  await expect(form.getByText('Imposta di bollo estratto conto', { exact: false })).toHaveCount(1)
  await page.keyboard.press('Escape')
  await page.locator('[data-page=moves]').first().click()
  await page.getByRole('button', { name: /In arrivo e stime/ }).click()
  await expect(
    page.locator('.fin-ledger').filter({ hasText: 'Imposta di bollo estratto conto' }),
  ).toHaveCount(1)
  expect((await archive.read()).data.moves).toHaveLength(1)
})

test('primo giorno monitorato senza incremento patrimoniale fittizio', async ({ archive, page }) => {
  const day = '2026-12-27'
  await archive.write({ ...blank(), accounts: [{ ...account, start: day }] })
  await visit(page, archive, 'home', day)
  await expect(page.getByText('Monitoraggio dal 27 dicembre 2026')).toBeVisible()
  await page.goto(archive.url + '/#wealth')
  await expect(page.getByText('Confronto mensile non disponibile')).toBeVisible()
  await expect(page.getByText(/Prima rilevazione del patrimonio/)).toBeVisible()
  await page.getByLabel('Situazione al').fill('2026-12-26')
  await expect(page.getByText(/Nessuna rilevazione alla data selezionata/)).toBeVisible()
  await page.goto(archive.url + '/#trends')
  await expect(page.getByLabel('Fino al mese')).toHaveValue('2026-12')
  await expect(page.getByText(/27\/12\/2026 – 27\/12\/2026/)).toBeVisible()
})

test('calendario e report distinguono il saldo zero dai giorni prima dell’apertura', async ({
  archive,
  page,
}) => {
  await archive.write({ ...blank(), accounts: [{ ...account, start: '2026-01-10', value: 0 }] })
  await visit(page, archive, 'calendar')
  await expect(page.getByRole('button', { name: '2026-01-09' })).toContainText('—')
  await expect(page.getByRole('button', { name: '2026-01-10' })).toContainText('0,00 €')
  await page.goto(archive.url + '/#reports')
  await expect(page.getByText(/Dati disponibili dal 10\/01\/2026/)).toBeVisible()
})

test('il report rispetta la data del conto filtrato e conserva il periodo richiesto', async ({
  archive,
  page,
}) => {
  await archive.write({
    ...blank(),
    accounts: [account, { ...account, id: 'later', name: 'Riserva', start: '2026-01-11' }],
  })
  await visit(page, archive, 'reports')
  await page.locator('summary').filter({ hasText: 'Filtri' }).click()
  const instrument = page.getByLabel('Conto o carta')
  await instrument.selectOption('later')
  await expect(page.getByText(/Dati disponibili dal 11\/01\/2026/)).toBeVisible()
  await instrument.selectOption('bank')
  await expect(page.getByText(/Dati disponibili dal/)).toHaveCount(0)
})

test('il tooltip della liquidità futura mostra la previsione a zero e omette il saldo assente', async ({
  archive,
  page,
}) => {
  await archive.write({ ...blank(), accounts: [{ ...account, value: 0 }] })
  // ECharts paints rich-text tooltips on the canvas, outside the accessibility tree.
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.closest('.hero') && /Saldo|Previsione|€/.test(text)) {
        this.canvas.dataset.drawn = (this.canvas.dataset.drawn ?? '') + text + '\n'
      }
      return draw.call(this, text, ...args)
    }
  })
  await visit(page, archive, 'home', start)
  const chart = page.locator('.hero canvas').first()
  await chart.hover()
  await expect(chart).toHaveAttribute('data-drawn', /Previsione\s*0,00\s*€/)
  expect(await chart.getAttribute('data-drawn')).not.toMatch(/Saldo|NaN/)
})

test('stipendio ricorrente di dicembre assegnato al budget di gennaio dopo la ricarica', async ({
  archive,
  page,
}) => {
  await archive.write({ ...blank(), accounts: [account] })
  await visit(page, archive, 'accounts', '2026-12-27')
  await page.getByRole('button', { name: 'Movimento', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const next = dialog.getByLabel('Usa per il budget del mese successivo')
  await expect(next).toHaveCount(0)
  await dialog.getByRole('radio', { name: 'Entrata' }).check()
  await dialog.getByText('Contabilizzazione e date').click()
  await expect(next).not.toBeChecked()
  await dialog.getByLabel('Descrizione').fill('Compenso mensile')
  await dialog.getByLabel('Importo (€)').fill('1500')
  await dialog.getByLabel('Categoria', { exact: true }).fill('Stipendio')
  await dialog.getByText('Ricorrenza Una volta').click()
  await dialog.getByLabel('Frequenza').selectOption({ label: 'Ogni mese' })
  await next.check()
  await dialog.getByRole('button', { name: 'Salva movimento' }).click()
  await expect(dialog).toBeHidden()
  expect((await archive.read()).data.moves[0]).toMatchObject({ nextBudgetMonth: true, start: '2026-12-27' })
  await page.reload()
  await page.locator('[data-page=budget]').click()
  const panel = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Entrate per il budget' }) })
  await expect(panel.locator('strong').first()).toHaveText('0,00 €')
  await page.getByRole('button', { name: 'Mese successivo' }).click()
  await expect(panel.locator('strong').first()).toHaveText('1.500,00 €')
  await panel.locator('summary').click()
  await expect(panel.getByText(/27\/12\/2026 · Confermata · Budget 01\/2027/)).toBeVisible()
  await expect(panel.getByText(/27\/01\/2027 · Attesa · Budget 02\/2027 · Esclusa/)).toBeVisible()
})
