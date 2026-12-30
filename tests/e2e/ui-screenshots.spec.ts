import { expect, test, type Page } from '@playwright/test'
import {
  login,
  primeLocale,
  registerUser,
  trackErrors,
  waitServerReady,
  waitForApp,
  type TestUser,
} from './helpers'
import { captureUiScreenshot } from './support/screenshot-upload'

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

// Minimal 1×1 PNG: the upload endpoint verifies magic bytes, not just MIME.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

let teacher: TestUser | undefined
let student: TestUser | undefined
let joinCode = ''
let assignmentId = ''
let submissionId = ''

function openDialog(page: Page) {
  return page.locator('dialog:visible')
}

test.beforeAll(async () => {
  await waitServerReady()
})

// Serial: steps share module state (users, ids) and each step's screenshot
// depends on the previous step's fixture. Retries stay at 0 — a retried step
// would re-run without the state its predecessors set up.
test.describe.configure({ mode: 'serial', retries: 0 })

test.describe('ui screenshots (issue #94)', () => {
  test('teacher registers and reaches the dashboard', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    teacher = await registerUser(page, 'teacher')

    await expect(page).toHaveURL(/\/teacher$/)
    await expect(page.locator('[data-dashboard-stats]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'teacher-dashboard')
    errors.expectNoErrors()
  })

  test('teacher creates a class', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)

    await page.goto('/teacher/classes')
    await waitForApp(page)
    await page.locator('[data-desktop-new-class]').click()
    const dialog = openDialog(page)
    await expect(dialog).toBeVisible()
    await dialog
      .locator('[data-new-class-form] input')
      .nth(0)
      .fill(`E2E screenshot třída ${Date.now()}`)
    await dialog.locator('[data-new-class-form] input').nth(1).fill('Kybernetika a robotika')
    await dialog.locator('[data-new-class-form] input').nth(2).fill('2099/2100')
    await dialog.locator('[data-new-class-form] button[type="submit"]').click()

    await page.waitForURL(new RegExp(`/teacher/classes/${UUID_PATTERN}`))
    await waitForApp(page)
    const inviteCode = page.locator('[data-invite-code]')
    joinCode = (await inviteCode.textContent())?.trim() ?? ''
    expect(joinCode).toMatch(/^[A-Z0-9]{8}$/)
    await captureUiScreenshot(page, testInfo, 'teacher-class-detail')
    errors.expectNoErrors()
  })

  test('student registers and joins the class', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    student = await registerUser(page, 'student')

    await expect(page).toHaveURL(/\/student$/)
    await expect(page.locator('[data-app-sidebar]')).toContainText('Žák')
    await captureUiScreenshot(page, testInfo, 'student-dashboard-empty')

    await page.goto('/join')
    await waitForApp(page)
    await page.locator('#join-code').fill(joinCode)
    await page.locator('[data-join-form] button[type="submit"]').click()
    await page.waitForURL(/\/student$/)
    await waitForApp(page)
    await expect(page.locator('[data-app-sidebar]')).toContainText(student.name)
    await captureUiScreenshot(page, testInfo, 'student-dashboard-joined')
    errors.expectNoErrors()
  })

  test('teacher creates an assignment with criteria', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)

    await page.locator('[data-new-assignment]').click()
    await page.waitForURL(/\/teacher\/assignments\/new/)
    const form = page.locator('#create-assignment-form')
    await expect(form).toBeVisible()
    await page.fill('#assignment-name', `E2E screenshot zadání ${Date.now()}`)
    await page.fill('#assignment-points', '10')
    await page.click('#assignment-due')
    for (let attempt = 0; attempt < 36; attempt += 1) {
      if (await page.locator('[data-datetime-picker-day="2027-03-14"]').isVisible()) break
      await page.click('[data-datetime-picker-next-month]')
    }
    await page.click('[data-datetime-picker-day="2027-03-14"]')
    await page.fill('[data-datetime-picker-hour]', '23')
    await page.fill('[data-datetime-picker-minute]', '59')
    await page.fill('#assignment-description', 'Vyřešte všechny rovnice včetně zkoušky.')
    await page.click('[data-criteria-add]')
    const row = form.locator('[data-criteria-editor] ol li')
    await expect(row).toHaveCount(1)
    await row.locator('input[type="text"]').fill('Úloha 1')
    await row.locator('input[type="number"]').fill('10')
    await row.locator('textarea').fill('Správný postup i výsledek.')
    await expect(form.locator('[data-criteria-sum]')).toHaveText('Součet 10 z 10 bodů')
    await form.getByRole('button', { name: 'Vytvořit zadání' }).click()

    await page.waitForURL(new RegExp(`/teacher/assignments/${UUID_PATTERN}`))
    assignmentId = new URL(page.url()).pathname.split('/').pop()!
    await waitForApp(page)
    await expect(page.locator('[data-assignment-title]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'teacher-assignment-detail')
    errors.expectNoErrors()
  })

  test('teacher uploads work and assigns it to the student', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)

    await page.goto(`/teacher/assignments/${assignmentId}`)
    await waitForApp(page)
    await page.locator('[data-upload-work]').click()
    const uploadDialog = openDialog(page)
    await expect(uploadDialog).toBeVisible()
    await uploadDialog.locator('#upload-work-files').setInputFiles({
      name: 'prace.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    })
    await uploadDialog.locator('[data-upload-submit]').click()
    await expect(uploadDialog).toBeHidden()
    const row = page.locator('[data-submission-row]')
    await expect(row).toHaveCount(1)
    await expect(row.locator('[data-status-chip]')).toHaveText('Nahráno')
    await captureUiScreenshot(page, testInfo, 'teacher-assignment-submissions')

    const list = await page.request.get(`/api/assignments/${assignmentId}/submissions`)
    const { items } = (await list.json()) as { items: { id: string }[] }
    expect(items).toHaveLength(1)
    submissionId = items[0]!.id

    await row.locator('[data-assign-submission]').click()
    const assignDialog = openDialog(page)
    await expect(assignDialog).toBeVisible()
    await assignDialog.locator('#assign-student').click()
    await assignDialog.locator('[role="option"]', { hasText: student!.name }).click()
    await assignDialog.locator('[data-assign-submit]').click()
    await expect(assignDialog).toBeHidden()
    await expect(row.locator('[data-student-name]')).toHaveText(student!.name)
    await captureUiScreenshot(page, testInfo, 'teacher-assignment-assigned')
    errors.expectNoErrors()
  })

  test('teacher reviews the submission, grades with the mock AI and approves it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)

    await page.goto(`/teacher/assignments/${assignmentId}/review/${submissionId}`)
    await waitForApp(page)
    await expect(page.locator('[data-review-panel]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'teacher-review-empty')

    await page.locator('[data-grade-button]').click()
    await expect(page.locator('[data-run-meta]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'teacher-review-ai-suggestion')

    // Approving requires the AI run to be applied as the working evaluation first.
    await page.locator('[data-apply-ai-run]').click()
    await expect(page.locator('[data-approve-button]')).toBeEnabled()

    await page.locator('[data-approve-button]').click()
    const approveDialog = openDialog(page)
    await expect(approveDialog.locator('[data-approve-confirm]')).toBeVisible()
    await approveDialog.locator('[data-approve-confirm]').click()
    await expect(page.locator('[data-action-success]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'teacher-review-approved')
    errors.expectNoErrors()
  })

  test('student sees the approved result', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, student!.email, student!.password)

    await page.goto('/student')
    await waitForApp(page)
    // Approval alone does not publish: the teacher did not publish, so the
    // student dashboard still shows the empty-results state.
    await expect(
      page.getByRole('heading', { name: 'Zatím žádné zveřejněné výsledky' }),
    ).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'student-dashboard-after-approval')
    errors.expectNoErrors()
  })

  test('teacher views the profile', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)

    await page.goto('/profile')
    await waitForApp(page)
    await expect(page.locator('[data-profile-name-form]')).toBeVisible()
    await captureUiScreenshot(page, testInfo, 'teacher-profile')
    errors.expectNoErrors()
  })
})
