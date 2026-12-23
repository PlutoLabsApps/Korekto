import { defineConfig, devices } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const PORT = 3020
const S3_STUB_PORT = 3011
const BASE_URL = `http://127.0.0.1:${PORT}`
const S3_CERT = fileURLToPath(new URL('./tests/e2e/support/s3-stub-cert.pem', import.meta.url))

// Worktrees and clean clones have no `.env`; mirror the compose.yaml defaults instead of
// baking one machine's password into Git.
try {
  process.loadEnvFile('.env')
} catch {
  // Optional: the compose defaults below cover a fresh setup.
}

// One run id / commit for every worker of this invocation, so screenshot
// uploads (tests/e2e/support/screenshot-upload.ts) group under a single run.
// CI supplies both; only fill in what is missing.
if (!process.env.E2E_UI_TESTS_RUN_ID) {
  process.env.E2E_UI_TESTS_RUN_ID = randomUUID()
}
if (!process.env.E2E_UI_TESTS_COMMIT) {
  try {
    process.env.E2E_UI_TESTS_COMMIT = execSync('git rev-parse HEAD', {
      encoding: 'utf8',
    }).trim()
  } catch {
    // Not a git checkout: screenshot uploads will record the commit as unknown.
  }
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
  // The S3 stub must come up first: the dev server validates object storage
  // config lazily, so a missing endpoint only surfaces on the first upload.
  webServer: [
    {
      command: 'node tests/e2e/support/s3-stub.mjs',
      port: S3_STUB_PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'pipe',
      env: {
        S3_STUB_PORT: String(S3_STUB_PORT),
        S3_STUB_BUCKET: 'korekto',
      },
    },
    {
      command: 'npm run dev',
      port: PORT,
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
        // Point storage at the stub and trust its self-signed cert; these override
        // any `.env` values, so CI needs no storage configuration of its own.
        // The vhost-style SDK dials `bucket.<endpoint host>`, so both hosts need
        // a hosts-file entry (the committed cert carries both SANs).
        NUXT_OBJECT_STORAGE_ENDPOINT: `https://korekto.localhost:${S3_STUB_PORT}`,
        NUXT_OBJECT_STORAGE_REGION: 'fsn1',
        NUXT_OBJECT_STORAGE_BUCKET: 'korekto',
        NUXT_OBJECT_STORAGE_ACCESS_KEY_ID: 'e2e-access-key',
        NUXT_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'e2e-secret-key',
        NODE_EXTRA_CA_CERTS: S3_CERT,
        // Deterministic grading for the review flow: never use a real provider
        // (and its API key) from a local `.env` during E2E.
        NUXT_AI_PROVIDER: 'mock',
      },
    },
  ],
})
