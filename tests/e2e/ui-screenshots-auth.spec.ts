import { expect, test } from '@playwright/test'
import { primeLocale, trackErrors, waitServerReady, waitForApp } from './helpers'
import { captureUiScreenshot } from './support/screenshot-upload'

test.beforeAll(async () => {
  await waitServerReady()
})

test.describe('auth screenshots (issue #94)', () => {
  test('login page', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await page.goto('/login')
    await waitForApp(page)
    await expect(page.locator('[data-login-form]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'auth-login')
    errors.expectNoErrors()
  })

  test('registration page', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await page.goto('/register')
    await waitForApp(page)
    await expect(page.locator('#register-form')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'auth-register')
    errors.expectNoErrors()
  })
})
