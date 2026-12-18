import { expect, test, type Page } from '@playwright/test'

const TEACHER_EMAIL = 'jana@skola.cz'
const TEACHER_PASSWORD = 'heslo1234'

// Dev-server pages hydrate after load; clicking before that submits natively.
async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt')
    return Boolean(root && (root as { __vue_app__?: unknown }).__vue_app__)
  })
}

test('creates an assignment with criteria, shows it on the detail page and edits it', async ({
  page,
}) => {
  await page.goto('/')
  await waitForHydration(page)
  await page.fill('#login-email', TEACHER_EMAIL)
  await page.fill('#login-password', TEACHER_PASSWORD)
  await page.getByRole('button', { name: 'Pokračovat', exact: true }).click()
  await page.waitForURL(/dashboard/)
  await page.goto('/teacher')
  await waitForHydration(page)

  await page.getByRole('button', { name: 'Nové zadání' }).first().click()
  const dialog = page.locator('dialog')
  await expect(dialog).toBeVisible()

  await page.fill('#assignment-name', 'E2E rovnice')
  await page.selectOption('#assignment-class', { index: 0 })
  await page.fill('#assignment-points', '10')
  await page.fill('#assignment-due', '2027-03-14T23:59')
  await page.fill('#assignment-description', 'Vyřešte všechny rovnice včetně zkoušky.')

  await page.click('[data-criteria-add]')
  const row = dialog.locator('[data-criteria-editor] ol li')
  await expect(row).toHaveCount(1)
  await row.locator('input[type="text"]').fill('Úloha 1')
  await row.locator('input[type="number"]').fill('10')
  await row.locator('textarea').fill('Správný postup i výsledek.')
  await expect(dialog.locator('[data-criteria-sum]')).toHaveText('Součet 10 z 10 bodů')

  await dialog.getByRole('button', { name: 'Vytvořit zadání' }).click()
  await page.waitForURL(/\/teacher\/assignments\/[0-9a-f-]{36}/)

  await expect(page.locator('h1')).toHaveText('E2E rovnice')
  await expect(page.locator('[data-assignment-status]')).toHaveText('Aktivní')
  const criteria = page.locator('[data-assignment-criteria] li')
  await expect(criteria).toHaveCount(1)
  await expect(criteria.first()).toContainText('Úloha 1')
  await expect(criteria.first()).toContainText('Správný postup i výsledek.')

  await page.click('[data-edit-assignment]')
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
})
