import { defineConfig, devices } from '@playwright/test'

const PORT = 3020
const BASE_URL = `http://127.0.0.1:${PORT}`

// Worktrees and clean clones have no `.env`; mirror the compose.yaml defaults instead of
// baking one machine's password into Git.
try {
  process.loadEnvFile('.env')
} catch {
  // Optional: the compose defaults below cover a fresh setup.
}

const databaseUrl =
  process.env.NUXT_DATABASE_URL ??
  `postgres://${process.env.POSTGRES_USER ?? 'korekto'}:${process.env.POSTGRES_PASSWORD ?? 'korekto'}@localhost:${process.env.DB_PORT ?? '5432'}/${process.env.POSTGRES_DB ?? 'korekto'}`

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 0 : 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    // i18n detects the browser language; the product default is Czech.
    locale: 'cs-CZ',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'pipe',
    env: {
      // `nuxt dev` reads NUXT_PORT; APP_PORT only configures the Docker compose stacks.
      NUXT_PORT: String(PORT),
      // Bind IPv4 explicitly: runners may resolve `localhost` to ::1 while the
      // suite talks to 127.0.0.1, which shows up as ERR_CONNECTION_REFUSED.
      NUXT_HOST: '127.0.0.1',
      NUXT_DATABASE_URL: databaseUrl,
      KOREKTO_E2E: 'true',
    },
  },
})
