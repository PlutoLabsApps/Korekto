import { expect, test } from '@playwright/test'
import {
  login,
  logout,
  primeLocale,
  registerUser,
  trackErrors,
  waitServerReady,
  waitForApp,
} from './helpers'

test.beforeAll(async () => {
  await waitServerReady()
})

test.describe('auth', () => {
  test('teacher registers, reaches the dashboard, logs out and logs back in', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop shell is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    const user = await registerUser(page, 'teacher')

    await expect(page).toHaveURL(/\/teacher$/)
    const sidebar = page.locator('[data-app-sidebar]')
    await expect(sidebar).toContainText(user.name)
    await expect(sidebar).toContainText('Učitel')
    await expect(sidebar.locator('a[aria-current="page"]')).toHaveText('Přehled')
    await expect(page.locator('[data-dashboard-stats]')).toBeVisible()

    await logout(page)
    await expect(page.locator('[data-login-form]')).toBeVisible()

    await login(page, user.email, user.password)
    await expect(page).toHaveURL(/\/teacher$/)
    await expect(sidebar).toContainText(user.name)

    errors.expectNoErrors()
  })

  test('student registers and reaches the student dashboard', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop shell is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    const user = await registerUser(page, 'student')

    await expect(page).toHaveURL(/\/student$/)
    const sidebar = page.locator('[data-app-sidebar]')
    await expect(sidebar).toContainText(user.name)
    await expect(sidebar).toContainText('Žák')
    await expect(sidebar.locator('a[aria-current="page"]')).toHaveText('Výsledky')
    await expect(page.getByRole('heading', { name: 'Moje výsledky' })).toBeVisible()

    errors.expectNoErrors()
  })

  test('invalid login shows a readable error', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop shell is covered here')
    const errors = trackErrors(page, [/status of 401/])
    await primeLocale(page)
    await page.goto('/login')
    await waitForApp(page)
    await page.locator('#login-email').fill('nobody@example.com')
    await page.locator('#login-password').fill('e2e-passw0rd')
    await page.locator('[data-login-form] button[type="submit"]').click()

    await expect(page.locator('[data-login-form] [role="alert"]')).toHaveText(
      'Nesprávný e-mail nebo heslo.',
    )
    await expect(page).toHaveURL(/\/login$/)

    errors.expectNoErrors()
  })

  test('duplicate registration email reports the taken address', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop shell is covered here')
    const errors = trackErrors(page, [/status of 409/])
    await primeLocale(page)
    const user = await registerUser(page, 'teacher')
    await logout(page)

    await page.goto('/register')
    await waitForApp(page)
    await page.locator('#name').fill('E2E duplicate')
    await page.locator('#email').fill(user.email)
    await page.locator('#password').fill(user.password)
    await page.locator('input[name="role"][value="teacher"]').check()
    await page.locator('#register-form button[type="submit"]').click()

    await expect(page.locator('#register-form [role="alert"]')).toHaveText(
      'Tento e-mail je už zaregistrovaný.',
    )
    await expect(page).toHaveURL(/\/register$/)

    errors.expectNoErrors()
  })

  test('registration validates fields before submitting', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop shell is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await page.goto('/register')
    await waitForApp(page)
    await page.locator('#email').fill('not-an-email')
    await page.locator('#password').fill('short')
    await page.locator('#register-form button[type="submit"]').click()

    await expect(page.locator('#name-error')).toHaveText('Zadejte jméno.')
    await expect(page.locator('#email-error')).toHaveText('Zadejte platný e-mail.')
    await expect(page.locator('#password-error')).toHaveText('Heslo musí mít alespoň 8 znaků.')
    await expect(page).toHaveURL(/\/register$/)

    errors.expectNoErrors()
  })

  test('unauthenticated /dashboard redirects to login and returns after login', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop shell is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)

    await page.goto('/dashboard')
    await page.waitForURL(/\/login\?redirect=/)
    await waitForApp(page)
    await expect(page.locator('[data-login-form]')).toBeVisible()

    const user = await registerUser(page, 'teacher')
    await expect(page).toHaveURL(/\/teacher$/)
    await logout(page)

    await page.goto('/dashboard')
    await page.waitForURL(/\/login\?redirect=/)
    await waitForApp(page)
    await page.locator('#login-email').fill(user.email)
    await page.locator('#login-password').fill(user.password)
    await page.locator('[data-login-form] button[type="submit"]').click()
    await expect(page).toHaveURL(/\/teacher$/)

    errors.expectNoErrors()
  })
})
