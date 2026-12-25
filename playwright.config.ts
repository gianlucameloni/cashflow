import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const port = process.env.TEST_PORT || '3187'
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: 'e2e',
  use: { baseURL, locale: 'it-IT' },
  webServer: {
    command: 'node dist-server/server.js',
    url: baseURL,
    env: { DATA_DIR: mkdtempSync(join(tmpdir(), 'cashflow-')), PORT: port, HOST: '127.0.0.1' },
  },
})
