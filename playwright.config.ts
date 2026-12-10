import { defineConfig } from '@playwright/test'

const origin = 'http://127.0.0.1:4173'
const baseURL = new URL(process.env.WORDLEVERSE_BASE_PATH || '/', origin).href

export default defineConfig({
  testDir: './tests/browser',
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL,
    browserName: 'chromium',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
  },
})
