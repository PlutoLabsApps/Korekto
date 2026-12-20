import { expect, test } from '@playwright/test'
import { primeLocale, registerUser, trackErrors, waitServerReady } from './helpers'

test.beforeAll(async () => {
  await waitServerReady()
})

test.describe('mobile auth shell', () => {
  test('teacher registers and reaches the dashboard through the mobile shell', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'mobile viewport only')
    const errors = trackErrors(page)
    await primeLocale(page)
    await registerUser(page, 'teacher')

    await expect(page).toHaveURL(/\/teacher$/)
    await expect(page.locator('[data-app-sidebar]')).toBeHidden()
    await expect(page.locator('[data-mobile-dashboard-stats]')).toBeVisible()

    const bottomNav = page.locator('[data-bottom-nav]')
    await expect(bottomNav).toBeVisible()
    await expect(bottomNav.locator('a, button')).toHaveCount(4)
    await expect(bottomNav).toContainText('Přehled')
    // Profil became a real link in #73; search and notifications are the disabled placeholders.
    const profilItem = bottomNav.locator('a', { hasText: 'Profil' })
    await expect(profilItem).toHaveAttribute('href', '/profile')
    await expect(bottomNav.locator('button[disabled]')).toHaveCount(2)
    // The dev error-overlay badge floats over the bottom-right tab; dispatch the
    // click directly, like the logout step below.
    await profilItem.dispatchEvent('click')
    await page.waitForURL(/\/profile$/)
    await page.goBack()
    await page.waitForURL(/\/teacher$/)

    // The mobile shell has no logout control yet; the sidebar handler still works.
    await page.locator('[data-logout]').dispatchEvent('click')
    await page.waitForURL((url) => url.pathname === '/')
    await expect(page.locator('[data-login-form]')).toBeVisible()

    errors.expectNoErrors()
  })

  test.fixme('logout control in the mobile navigation shell — AppBottomNav has no logout yet (#18)', async () => {})
})
