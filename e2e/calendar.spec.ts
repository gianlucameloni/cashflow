import { expect } from '@playwright/test'
import { test, visit } from './archive'
import { blank } from '../src/data'

const date = '2026-08-15'
function sample() {
  const d = blank()
  const start = '2026-07-01'
  d.accounts = [
    { id: 'a', name: 'Corrente', start, value: 500000 },
    { id: 'c', name: 'Contanti', kind: 'cash', start, value: 20000 },
  ]
  d.cards = [
    {
      id: 'k',
      name: 'Carta',
      account: 'a',
      start,
      close: 5,
      pay: 15,
      limit: 100000,
      stamp: { threshold: 7747, amount: 200 },
    },
  ]
  const move = { start: date, category: 'Altro' }
  d.moves = [
    { ...move, id: 'old', name: 'Spesa di luglio', account: 'k', start: '2026-07-20', value: -9000 },
    { ...move, id: 'duty', name: 'Imposta di bollo', account: 'a', value: -855 },
    { ...move, id: 'wire', name: 'Bonifico in attesa', account: 'a', value: -3000, status: 'pending' },
    { ...move, id: 'cash', name: 'Mercato rionale con un nome molto lungo', account: 'c', value: -1200 },
    { ...move, id: 'move', name: 'Prelievo', kind: 'transfer', account: 'a', to: 'c', value: -5000 },
    { ...move, id: 'card', name: 'Libreria', account: 'k', value: -2500 },
  ]
  return d
}

test('Calendario: ogni operazione mostra se passa da carta, conto, contanti o giroconto', async ({
  page,
  archive,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await archive.write(sample())
  await visit(page, archive, 'calendar', date)
  const rows = page.locator('.day-rows')
  const icon = (name: string | RegExp, kind: string) =>
    expect(rows.getByRole('button', { name }).first().locator('svg')).toHaveClass(
      new RegExp('lucide-' + kind),
    )
  async function check() {
    await icon(/^Imposta di bollo Corrente/, 'landmark')
    await icon('Bonifico in attesa', 'landmark')
    await icon(/^(Addebito|Estratto).*Carta|^Carta/, 'landmark')
    await icon('Mercato rionale', 'wallet')
    await icon('Prelievo', 'arrow-right-left')
    await icon('Libreria', 'credit-card')
  }
  await check()
  // The statement keeps its expandable lines, aligned with the text of its row.
  const bill = rows.locator('details')
  const line = bill.getByRole('button', { name: 'Spesa di luglio' })
  await expect(line).toBeHidden()
  await bill.locator('summary').click()
  await expect(line).toBeVisible()
  // Rows follow each other with no gap beyond their own padding.
  const duty = (await rows.getByRole('button', { name: /^Imposta di bollo/ }).boundingBox())!
  expect(duty.height).toBeLessThan(60)
  await page.getByRole('button', { name: 'Agenda', exact: true }).click()
  await check()
  await icon(/^Imposta di bollo estratto conto/, 'credit-card')
})
