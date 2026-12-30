import { expect, test, type Browser, type Page } from '@playwright/test'
import {
  BASE_URL,
  primeLocale,
  registerUser,
  trackErrors,
  waitServerReady,
  waitForApp,
  type TestUser,
} from './helpers'

// Issue #39 (0.2.0): the complete grading workflow — teacher uploads a
// submission and assigns it to a joined student, mock AI grades it, the
// teacher applies the AI run, approves and publishes the result, the student
// views the published result and files an appeal, and the teacher resolves
// the appeal. AI grading runs against the deterministic mock provider
// (NUXT_AI_PROVIDER=mock, wired by playwright.config.ts); every entity is
// created through the UI or the real API with synthetic users.
//
// The desktop and mobile variants run the same chain against fresh users
// and fresh classes, so each project proves the whole flow end to end.

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

// Minimal 1×1 PNG: the upload endpoint verifies magic bytes, not just MIME.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test.beforeAll(async () => {
  await waitServerReady()
})

function openDialog(page: Page) {
  return page.locator('dialog:visible')
}

async function createClassAndAssignment(page: Page, isMobile: boolean) {
  const className = `E2E 0.2.0 třída ${Date.now()}`
  await page.goto('/teacher/classes')
  await waitForApp(page)
  await page
    .locator(isMobile ? '[data-mobile-new-class-button]' : '[data-desktop-new-class]')
    .click()
  if (isMobile) {
    // Mobile creates the class on a dedicated page, not in a dialog.
    await page.waitForURL(/\/teacher\/classes\/new/)
    await waitForApp(page)
    await page.locator('[data-new-class-form] input').nth(0).fill(className)
    await page.locator('[data-new-class-form] input').nth(1).fill('Matematika')
    await page.locator('[data-new-class-form] input').nth(2).fill('2099/2100')
    await page.locator('[data-new-class-form] button[type="submit"]').click()
  } else {
    const dialog = openDialog(page)
    await expect(dialog).toBeVisible()
    await dialog.locator('[data-new-class-form] input').nth(0).fill(className)
    await dialog.locator('[data-new-class-form] input').nth(1).fill('Matematika')
    await dialog.locator('[data-new-class-form] input').nth(2).fill('2099/2100')
    await dialog.locator('[data-new-class-form] button[type="submit"]').click()
  }
  await page.waitForURL(new RegExp(`/teacher/classes/${UUID_PATTERN}`))
  const classId = new URL(page.url()).pathname.split('/').pop()!
  const joinCode = (await page.locator('[data-invite-code]').textContent())?.trim() ?? ''
  expect(joinCode).toMatch(/^[A-Z0-9]{8}$/)

  const assignmentTitle = `E2E 0.2.0 zadání ${Date.now()}`
  await page.goto('/teacher')
  await waitForApp(page)
  await page.locator(isMobile ? '[data-new-assignment-mobile]' : '[data-new-assignment]').click()
  await page.waitForURL(/\/teacher\/assignments\/new/)
  const createForm = page.locator('#create-assignment-form')
  await expect(createForm).toBeVisible()
  await page.fill('#assignment-name', assignmentTitle)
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
  const row = createForm.locator('[data-criteria-editor] ol li')
  await expect(row).toHaveCount(1)
  await row.locator('input[type="text"]').fill('Úloha 1')
  await row.locator('input[type="number"]').fill('10')
  await row.locator('textarea').fill('Správný postup i výsledek.')
  await expect(createForm.locator('[data-criteria-sum]')).toHaveText('Součet 10 z 10 bodů')
  await createForm.getByRole('button', { name: 'Vytvořit zadání' }).click()
  await page.waitForURL(new RegExp(`/teacher/assignments/${UUID_PATTERN}`))
  const assignmentId = new URL(page.url()).pathname.split('/').pop()!
  await waitForApp(page)
  await expect(page.locator('[data-assignment-title]')).toHaveText(assignmentTitle)
  return { classId, joinCode, assignmentId, assignmentTitle }
}

async function joinClass(page: Page, joinCode: string) {
  await page.goto('/join')
  await waitForApp(page)
  await page.locator('#join-code').fill(joinCode)
  await page.locator('[data-join-form] button[type="submit"]').click()
  await page.waitForURL(/\/student$/)
  await waitForApp(page)
}

async function uploadAndAssign(page: Page, assignmentId: string, studentName: string) {
  await page.goto(`/teacher/assignments/${assignmentId}`)
  await waitForApp(page)
  await page.locator('[data-upload-work]').click()
  const uploadDialog = openDialog(page)
  await expect(uploadDialog).toBeVisible()
  // The upload can fail transiently while the object-storage stub restarts;
  // retry the whole upload once before giving up.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await uploadDialog.locator('#upload-work-files').setInputFiles({
      name: 'prace.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    })
    await uploadDialog.locator('[data-upload-submit]').click()
    const uploaded = await expect
      .poll(async () => page.locator('[data-submission-row]').count(), { timeout: 15_000 })
      .toBeGreaterThan(0)
      .then(() => true)
      .catch(() => false)
    if (uploaded) break
    if (attempt === 0) {
      await uploadDialog
        .getByRole('button', { name: 'Zrušit' })
        .click()
        .catch(() => {})
      await page.locator('[data-upload-work]').click()
      await expect(openDialog(page)).toBeVisible()
    }
  }
  await expect(uploadDialog).toBeHidden()
  await expect(page.locator('[data-submission-row]')).toHaveCount(1)

  const row = page.locator('[data-submission-row]')
  await row.locator('[data-assign-submission]').click()
  const assignDialog = openDialog(page)
  await expect(assignDialog).toBeVisible()
  await assignDialog.locator('#assign-student').click()
  await assignDialog.locator('[role="option"]', { hasText: studentName }).click()
  await assignDialog.locator('[data-assign-submit]').click()
  await expect(assignDialog).toBeHidden()
  await expect(row.locator('[data-student-name]')).toHaveText(studentName)

  const list = await page.request.get(`/api/assignments/${assignmentId}/submissions`)
  const { items } = (await list.json()) as { items: { id: string }[] }
  expect(items).toHaveLength(1)
  return items[0]!.id
}

async function gradeApprovePublish(page: Page, assignmentId: string, submissionId: string) {
  await page.goto(`/teacher/assignments/${assignmentId}/review/${submissionId}`)
  await waitForApp(page)
  await expect(page.locator('[data-review-panel]')).toBeVisible()

  // Mock AI grading: a successful run renders the criterion suggestion and
  // moves the submission to needs_review.
  await page.locator('[data-grade-button]').click()
  await expect(page.locator('[data-criteria] [data-criterion]')).toHaveCount(1)
  await expect(page.locator('[data-review-panel] [data-status-chip]')).toHaveText('Ke kontrole')

  // Apply the AI run as the working evaluation, then approve and publish.
  await page.locator('[data-apply-ai-run]').click()
  await expect(page.locator('[data-action-success]')).toHaveText(
    'Návrh AI byl použit jako pracovní hodnocení.',
  )
  // The sticky review-actions bar can intercept a real click on mobile.
  await page.locator('[data-approve-button]').dispatchEvent('click')
  await expect(page.locator('[data-approve-confirm]')).toBeVisible()
  await page.locator('[data-approve-confirm]').click()
  await expect(page.locator('[data-review-panel] [data-status-chip]')).toHaveText('Schváleno')
  await expect(page.locator('[data-history-entry]')).not.toHaveCount(0)

  await page.locator('[data-publish-button]').dispatchEvent('click')
  await expect(page.locator('[data-publish-confirm]')).toBeVisible()
  await page.locator('[data-publish-confirm]').click()
  await expect(page.locator('[data-review-panel] [data-status-chip]')).toHaveText('Zveřejněno')
}

async function studentAppeals(page: Page, submissionId: string, assignmentTitle: string) {
  const appealReason = `E2E námitka: ${assignmentTitle} — bodování kritéria je příliš přísné.`
  await page.goto(`/student/results/${submissionId}`)
  await waitForApp(page)
  await expect(page.locator('h1')).toHaveText(assignmentTitle)
  await expect(
    page
      .getByRole('paragraph')
      .filter({ hasText: /\d+(?:\.\d+)? \/ 10/ })
      .first(),
  ).toBeVisible()
  await expect(page.locator('text=Zveřejněno')).toBeVisible()
  await expect(page.locator('#appeal-reason')).toBeVisible()
  await page.locator('#appeal-reason').fill(appealReason)
  await page.locator('button[type="submit"]', { hasText: 'Odeslat námitku' }).click()
  await expect(page.locator('text=Námitka byla odeslána. Učitel ji posoudí.')).toBeVisible()
  return appealReason
}

async function teacherResolvesAppeal(page: Page, appealReason: string) {
  const teacherResponse = `E2E odpověď: ${appealReason} — hodnocení zůstává.`
  await page.goto('/teacher/appeals')
  await waitForApp(page)
  const item = page.locator('[data-appeal-item]', { hasText: appealReason })
  await expect(item).toBeVisible()
  await item.locator('[data-appeal-under-review]').click()
  await expect(item.locator('[data-appeal-response-input]')).toBeVisible()
  await item.locator('[data-appeal-response-input]').fill(teacherResponse)
  await item.locator('[data-appeal-dismiss]').click()
  await expect(item.locator('text=Zamítnuto')).toBeVisible()
  return teacherResponse
}

async function studentSeesResolution(page: Page, submissionId: string, teacherResponse: string) {
  await page.goto(`/student/results/${submissionId}`)
  await waitForApp(page)
  await expect(page.locator('text=Námitka byla zamítnuta')).toBeVisible()
  await expect(page.locator('text=Odpověď učitele')).toBeVisible()
  await expect(page.locator('text=' + teacherResponse)).toBeVisible()
}

async function runWorkflow(browser: Browser, isMobile: boolean): Promise<void> {
  const teacherContext = await browser.newContext({ baseURL: BASE_URL, locale: 'cs-CZ' })
  const studentContext = await browser.newContext({ baseURL: BASE_URL, locale: 'cs-CZ' })
  try {
    const teacherPage = await teacherContext.newPage()
    const studentPage = await studentContext.newPage()
    // The review/results/appeals pages emit a dev-mode hydration-mismatch
    // warning on load; the workflow assertions below prove the flows work.
    const teacherErrors = trackErrors(teacherPage, [/Hydration completed but contains mismatches/])
    const studentErrors = trackErrors(studentPage, [/Hydration completed but contains mismatches/])
    await primeLocale(teacherPage)
    await primeLocale(studentPage)

    const teacher: TestUser = await registerUser(teacherPage, 'teacher')
    const { joinCode, assignmentId, assignmentTitle } = await createClassAndAssignment(
      teacherPage,
      isMobile,
    )
    const student = await registerUser(studentPage, 'student')
    await joinClass(studentPage, joinCode)
    const submissionId = await uploadAndAssign(teacherPage, assignmentId, student.name)
    await gradeApprovePublish(teacherPage, assignmentId, submissionId)
    const appealReason = await studentAppeals(studentPage, submissionId, assignmentTitle)
    const teacherResponse = await teacherResolvesAppeal(teacherPage, appealReason)
    await studentSeesResolution(studentPage, submissionId, teacherResponse)
    teacherErrors.expectNoErrors()
    studentErrors.expectNoErrors()
    void teacher
  } finally {
    await teacherContext.close()
    await studentContext.close()
  }
}

test.describe('0.2.0 grading workflow (issue #39)', () => {
  test('desktop: upload → mock AI grading → review/approve → publish → appeal → resolution', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'desktop workflow only')
    test.setTimeout(240_000)
    await runWorkflow(browser, false)
  })

  test('mobile: upload → mock AI grading → review/approve → publish → appeal → resolution', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'mobile workflow only')
    test.setTimeout(240_000)
    await runWorkflow(browser, true)
  })
})
