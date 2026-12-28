import { test as base, expect, type Page } from '@playwright/test'
import serve from '@fastify/static'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sectionOf } from '../src/pages'
import { server } from '../src/server'
import type { Data } from '../src/types'

type Snapshot = { version: number; data: Data }
type Archive = {
  url: string
  read(): Promise<Snapshot>
  write(data: Data, reopenFrom?: string): Promise<void>
  restart(): Promise<void>
}

// Each test has its own SQLite file and loopback port. Serve the production UI
// without starting scheduled price updates or notification deliveries.
export const test = base.extend<{ archive: Archive }>({
  archive: async ({ request }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'cashflow-browser-'))
    async function open(port: number) {
      const app = await server(dir, false)
      await app.register(serve, { root: resolve('dist') })
      await app.listen({ host: '127.0.0.1', port })
      return app
    }
    let app = await open(0)
    const address = app.addresses()[0]
    if (typeof address === 'string') throw Error('Porta TCP mancante')
    const port = address.port
    const url = 'http://127.0.0.1:' + port
    const read = async () => (await request.get(url + '/api')).json()
    try {
      await use({
        url,
        read,
        async write(data, reopenFrom) {
          const { version } = await read()
          const result = await request.put(url + '/api', { data: { version, data, reopenFrom } })
          expect(result.ok(), await result.text()).toBeTruthy()
        },
        async restart() {
          await app.close()
          app = await open(port)
        },
      })
    } finally {
      // The page is still open here and may hold keep-alive connections.
      const closed = app.close()
      app.server.closeAllConnections()
      await closed
      rmSync(dir, { recursive: true, force: true })
    }
  },
})

export async function visit(page: Page, archive: Archive, section: string, date = '2026-01-12') {
  await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'))
  await page.goto(archive.url + '/#' + section)
  await expect(page.locator('h1')).toBeVisible()
}

// Reach a page as a person does: its section in the menu, then its tab. A long
// section uses a list on phones. Open the menu first when it is collapsed.
export async function open(page: Page, id: string) {
  const { pages } = sectionOf(id)!
  await page
    .locator('[data-page=' + pages[0].id + ']')
    .first()
    .click()
  if (id === pages[0].id) return
  const tab = page.locator('#tab-' + id)
  const list = page.locator('.section-tabs select')
  await expect(tab.or(list).filter({ visible: true })).toHaveCount(1)
  if (await tab.isVisible()) await tab.click()
  else await list.selectOption(id)
  await expect(page).toHaveURL(new RegExp('#' + id + '$'))
}
