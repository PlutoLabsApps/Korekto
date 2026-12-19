import { expect, test } from '@playwright/test'
import { primeLocale, registerUser, trackErrors, waitServerReady, waitForApp } from './helpers'

test.beforeAll(async () => {
  await waitServerReady()
})

test.describe('locale', () => {
  test('language switcher changes the chrome and survives a reload', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the switcher lives in the desktop sidebar')
    const errors = trackErrors(page)
    await primeLocale(page, 'cs')
    await registerUser(page, 'teacher')

    const topbar = page.locator('[data-app-topbar]')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('lang', 'cs-CZ')
    await expect(topbar).toContainText('Přehled')
    await expect(page.locator('[data-logout]')).toHaveAttribute('aria-label', 'Odhlásit se')

    await page.locator('button[lang="en-US"]').click()
    await expect(html).toHaveAttribute('lang', 'en-US')
    await expect(topbar).toContainText('Overview')
    await expect(page.locator('[data-logout]')).toHaveAttribute('aria-label', 'Log out')
    await expect(page.locator('button[lang="en-US"]')).toHaveAttribute('aria-pressed', 'true')

    await page.reload()
    await waitForApp(page)
    await expect(html).toHaveAttribute('lang', 'en-US')
    await expect(topbar).toContainText('Overview')

    await page.locator('button[lang="cs-CZ"]').click()
    await expect(html).toHaveAttribute('lang', 'cs-CZ')
    await expect(topbar).toContainText('Přehled')
    await page.reload()
    await waitForApp(page)
    await expect(html).toHaveAttribute('lang', 'cs-CZ')
    await expect(topbar).toContainText('Přehled')

    errors.expectNoErrors()
  })
})
