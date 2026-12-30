import { expect, test, type Page } from '@playwright/test'
import { primeLocale, registerUser, trackErrors } from './helpers'

// Dev-server pages hydrate after load; clicking before that submits natively.
async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt')
    return Boolean(root && (root as { __vue_app__?: unknown }).__vue_app__)
  })
}

test('creates an assignment with criteria, shows it on the detail page and edits it', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'the creation flow is covered on desktop here')
  const errors = trackErrors(page)
  await primeLocale(page)
  // Synthetic per-run teacher: the old fixed jana@skola.cz user only exists in the
  // seeded :5434 database, so CI runs would never find it.
  await registerUser(page, 'teacher')

  // Seed one class through the API; the form flow below stays the tested surface.
  const className = `E2E třída ${Date.now()}`
  const classResponse = await page.request.post('/api/classes', {
    data: { name: className, subject: 'Matematika', schoolYear: '2024/25' },
  })
  expect(classResponse.ok()).toBeTruthy()
  await classResponse.json()

  await page.goto('/teacher')
  await waitForHydration(page)

  await page.locator('[data-new-assignment]').click()
  await page.waitForURL(/\/teacher\/assignments\/new/)
  const form = page.locator('#create-assignment-form')
  await expect(form).toBeVisible()

  await page.fill('#assignment-name', 'E2E rovnice')
  await page.fill('#assignment-points', '10')
  await page.click('#assignment-due')
  for (let attempt = 0; attempt < 36; attempt += 1) {
    if (await page.locator('[data-datetime-picker-day="2027-03-14"]').isVisible()) break
    await page.click('[data-datetime-picker-next-month]')
  }
  await page.click('[data-datetime-picker-day="2027-03-14"]')
  await page.fill('[data-datetime-picker-hour]', '23')
  await page.fill('[data-datetime-picker-minute]', '59')
  await page.click('[data-datetime-picker-apply]')
  await expect(page.locator('#assignment-due')).toContainText('23:59')
  await page.fill('#assignment-description', 'Vyřešte všechny rovnice včetně zkoušky.')

  await page.click('[data-criteria-add]')
  const row = form.locator('[data-criteria-editor] ol li')
  await expect(row).toHaveCount(1)
  await row.locator('input[type="text"]').fill('Úloha 1')
  await row.locator('input[type="number"]').fill('10')
  await row.locator('textarea').fill('Správný postup i výsledek.')
  await expect(form.locator('[data-criteria-sum]')).toHaveText('Součet 10 z 10 bodů')

  await form.getByRole('button', { name: 'Vytvořit zadání' }).click()
  await page.waitForURL(/\/teacher\/assignments\/[0-9a-f-]{36}/)

  await expect(page.locator('h1')).toHaveText('E2E rovnice')
  await expect(page.locator('[data-assignment-status]')).toHaveText('Aktivní')
  const criteria = page.locator('[data-assignment-criteria] li')
  await expect(criteria).toHaveCount(1)
  await expect(criteria.first()).toContainText('Úloha 1')
  await expect(criteria.first()).toContainText('Správný postup i výsledek.')

  await page.click('[data-edit-assignment]')
  const dialog = page.locator('dialog:visible')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('h2')).toHaveText('Upravit zadání')
  await expect(page.locator('#assignment-name')).toHaveValue('E2E rovnice')
  await expect(dialog.locator('[data-criteria-editor] ol li input[type="text"]')).toHaveValue(
    'Úloha 1',
  )

  await page.fill('#assignment-name', 'E2E rovnice II')
  await dialog.getByRole('button', { name: 'Uložit změny' }).click()
  await expect(dialog).toBeHidden()

  await expect(page.locator('h1')).toHaveText('E2E rovnice II')
  await expect(criteria).toHaveCount(1)
  await expect(criteria.first()).toContainText('Úloha 1')

  errors.expectNoErrors()
})
