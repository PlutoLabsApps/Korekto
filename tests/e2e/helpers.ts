import { expect, type Page } from '@playwright/test'

export type Role = 'teacher' | 'student'

export interface TestUser {
  role: Role
  name: string
  email: string
  password: string
}

const PASSWORD = 'e2e-passw0rd'
const RUN_STAMP = Date.now()
// Per-worker index: two workers starting in the same millisecond must not collide.
const WORKER_INDEX = process.env.TEST_WORKER_INDEX ?? '0'
let sequence = 0

function nextId(): number {
  sequence += 1
  return sequence
}

export function uniqueEmail(role: Role): string {
  return `e2e-${RUN_STAMP}-${WORKER_INDEX}-${nextId()}-${role}@example.com`
}

// Playwright browsers send Accept-Language: en-US, which would win locale detection
// over the app default; the cookie pins SSR and browser to the same locale.
export const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3020'

export async function primeLocale(page: Page, locale: 'cs' | 'en' = 'cs'): Promise<void> {
  await page.context().addCookies([{ name: 'korekto_locale', value: locale, url: BASE_URL }])
}

// Dev mode SSRs the page before hydrating it; Vue tags hydrated roots with
// __vueParentComponent, so this is the reliable "click handlers are live" signal.
export async function waitForApp(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const main = document.querySelector('main')
    return main !== null && '__vueParentComponent' in main
  })
}

export async function registerUser(page: Page, role: Role): Promise<TestUser> {
  const user: TestUser = {
    role,
    name: `E2E ${role}`,
    email: uniqueEmail(role),
    password: PASSWORD,
  }
  await page.goto('/register')
  await waitForApp(page)
  await page.locator('#name').fill(user.name)
  await page.locator('#email').fill(user.email)
  await page.locator('#password').fill(user.password)
  await page.locator(`input[name="role"][value="${role}"]`).check()
  await page.locator('#register-form button[type="submit"]').click()
  await page.waitForURL(new RegExp(`/${role}$`))
  await waitForApp(page)
  return user
}

export async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  await waitForApp(page)
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.locator('[data-login-form] button[type="submit"]').click()
  await page.waitForURL(/\/(dashboard|teacher|student)$/)
  await waitForApp(page)
}

export async function logout(page: Page): Promise<void> {
  await page.locator('[data-logout]').click()
  await page.waitForURL((url) => url.pathname === '/')
  await waitForApp(page)
}

const KNOWN_NOISE = [
  /favicon/i,
  /devtools/i,
  /__vite_ping/,
  /WebSocket/i,
  // Nuxt dev channels (error overlay, progress) and route-change navigation aborts
  // fire on every transition; they are dev-server artifacts, not app errors.
  /__nuxt_dev__\/(error|progress)/,
  /net::ERR_ABORTED/,
]

// Cold dev servers answer the first document and vite module requests with 503
// while vite compiles; a 503 on an API route after that is a real error.
function isColdCompileNoise(text: string, url: string, documentUrl: string): boolean {
  return /status of 503/.test(text) && (url.includes('/_nuxt/') || url === documentUrl)
}

export function trackErrors(
  page: Page,
  extraNoise: RegExp[] = [],
): {
  errors: () => string[]
  expectNoErrors: () => void
} {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const text = `console: ${message.text()}`
      if (!isColdCompileNoise(text, message.location().url, page.url())) {
        errors.push(text)
      }
    }
  })
  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`)
  })
  page.on('requestfailed', (request) => {
    errors.push(`requestfailed: ${request.url()} (${request.failure()?.errorText ?? 'unknown'})`)
  })
  return {
    errors: () => [...errors],
    expectNoErrors: () => {
      const noise = [...KNOWN_NOISE, ...extraNoise]
      const real = errors.filter((entry) => !noise.some((pattern) => pattern.test(entry)))
      expect(real, `Unexpected browser errors:\n${real.join('\n')}`).toEqual([])
    },
  }
}

// Nuxt dev binds its port before the first compile finishes (503s until ready);
// specs gate on this so first-attempt runs see a warm server. The deadline stays
// below the webServer timeout so this clearer message surfaces first.
export async function waitServerReady(): Promise<void> {
  const deadline = Date.now() + 150_000
  for (;;) {
    try {
      const response = await fetch(`${BASE_URL}/api/health`)
      if (response.ok) {
        return
      }
    } catch {
      // Server not listening yet.
    }
    if (Date.now() > deadline) {
      throw new Error('E2E dev server did not become ready in time')
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}
