import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'

const account = { id: 'a', name: 'Conto prova', value: 100000, start: '2026-01-01', color: '#abcdef' }
test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: 'reduce',
  timezoneId: 'Europe/Rome',
})
test.beforeEach(async ({ archive }) => {
  await archive.write({ ...blank(), accounts: [account] })
})

test('conto, suggerimento esplicito, annullamento e colore manuale persistente', async ({
  archive,
  page,
}) => {
  await visit(page, archive, 'accounts', '2026-12-27')
  const edit = page.getByRole('button', { name: 'Modifica Conto prova' })
  const form = page.getByRole('dialog', { name: 'Modifica conto' })
  const color = form.getByLabel('Colore', { exact: true })
  const bank = form.getByLabel('Banca', { exact: true })
  await edit.tap()
  await bank.fill('Mediobanca Premier')
  await expect(color).toHaveValue(account.color)
  await form.getByRole('button', { name: 'Usa Mediobanca Premier' }).tap()
  await expect(color).toHaveValue('#202742')
  await expect(form).toContainText('RGB 32, 39, 66')
  await form.getByRole('button', { name: 'Chiudi' }).tap()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.accounts).toEqual([account])
  await edit.tap()
  await expect(color).toHaveValue(account.color)
  await bank.fill('Wise')
  await form.getByRole('button', { name: 'Usa Wise' }).tap()
  await color.fill('#ba1234')
  await bank.fill('Fineco')
  await expect(color).toHaveValue('#ba1234')
  await form.getByRole('button', { name: 'Salva conto' }).tap()
  await expect(form).toBeHidden()
  await page.reload()
  await edit.tap()
  await expect(color).toHaveValue('#ba1234')
  expect((await archive.read()).data.accounts).toEqual([{ ...account, bank: 'Fineco', color: '#ba1234' }])
})

test('carta, ricerca locale e variante, chiusura da tastiera e salvataggio', async ({ archive, page }) => {
  await visit(page, archive, 'cards', '2026-12-27')
  await page.getByRole('button', { name: 'Nuova carta' }).tap()
  const form = page.getByRole('dialog', { name: 'Nuova carta' })
  const open = form.getByRole('button', { name: 'Colori dei marchi' })
  const palette = page.getByRole('dialog', { name: 'Colori dei marchi' })
  const search = palette.getByRole('searchbox')
  const color = form.getByLabel('Colore', { exact: true })
  await form.getByLabel('Nome', { exact: true }).fill('Carta prova')
  await form.getByLabel('Circuito', { exact: true }).fill('Mastercard')
  await expect(form.getByRole('button', { name: 'Usa Mastercard' })).toBeVisible()
  await open.focus()
  await page.keyboard.press('Enter')
  await expect(palette.getByRole('heading', { name: 'Suggeriti' })).toBeVisible()
  await search.fill('senza risultati')
  await expect(palette.getByRole('status')).toContainText('Nessun marchio')
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()
  await expect(open).toBeFocused()
  await expect(color).toHaveValue('#137f7b')
  await open.tap()
  await expect(search).toHaveValue('')
  await search.fill('master')
  await palette.getByRole('button', { name: 'Mastercard · RGB 247, 158, 27' }).tap()
  await expect(color).toHaveValue('#f79e1b')
  await expect(form).toContainText('RGB 247, 158, 27')
  await form.getByRole('button', { name: 'Salva carta' }).tap()
  await expect(form).toBeHidden()
  await expect(page.locator('.fin-personal-card')).toHaveCSS('color', 'rgb(0, 0, 0)')
  const { data } = await archive.read()
  expect(data.cards[0]).toMatchObject({
    name: 'Carta prova',
    account: 'a',
    circuit: 'Mastercard',
    color: '#f79e1b',
  })
  expect(data.accounts).toEqual([account])
})

test('Indietro chiude la palette e protegge anche una modifica del solo colore', async ({
  archive,
  page,
}) => {
  await visit(page, archive, 'accounts')
  await page.getByRole('button', { name: 'Modifica Conto prova' }).tap()
  const form = page.getByRole('dialog', { name: 'Modifica conto' })
  const open = form.getByRole('button', { name: 'Colori dei marchi' })
  await open.tap()
  await page.getByRole('searchbox').fill('Amex')
  await page.goBack()
  await expect(form.getByLabel('Colore', { exact: true })).toHaveValue(account.color)
  await expect(form.getByText('Modifiche non salvate')).toBeHidden()
  await open.tap()
  await page.getByRole('searchbox').fill('Amex')
  await page.getByRole('button', { name: /American Express · RGB/ }).tap()
  await expect(form).toBeVisible()
  page.once('dialog', (d) => d.dismiss())
  await page.goBack()
  await expect(form.getByLabel('Colore', { exact: true })).toHaveValue('#006fcf')
  await expect(form.getByText('Modifiche non salvate')).toBeInViewport()
  expect((await archive.read()).data.accounts).toEqual([account])
  await form.getByRole('button', { name: 'Salva conto' }).tap()
  await expect(form).toBeHidden()
  expect((await archive.read()).data.accounts).toEqual([{ ...account, color: '#006fcf' }])
})
