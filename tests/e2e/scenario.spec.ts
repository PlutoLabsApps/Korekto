import { expect, test, type Page } from '@playwright/test'
import {
  BASE_URL,
  login,
  primeLocale,
  registerUser,
  trackErrors,
  waitServerReady,
  waitForApp,
  type TestUser,
} from './helpers'

// Issue #18: the full v0.1.0 main scenario — registration → class → join →
// assignment → upload → assign — plus authorization and failure paths.
//
// UI-driven steps: teacher/student registration, class creation dialog, invite
// code copy/rotate/toggle, join flow, assignment dialog, upload dialog and
// assign dialog. Seeded steps: nothing — every entity is created through the UI
// or the real API, and each test logs in with the synthetic users below.
//
// Steps run in serial mode and share module state (users, ids); a failing step
// cascades so the trace points at the first broken link.

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

// Minimal 1×1 PNG: the upload endpoint verifies magic bytes, not just MIME.
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

let teacher: TestUser | undefined
let student: TestUser | undefined
let classId = ''
let joinCode = ''
let className = ''
let assignmentId = ''
let assignmentTitle = ''

async function expectNoHorizontalOverflow(page: Page) {
  const overflowPx = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflowPx, 'no horizontal overflow').toBeLessThanOrEqual(0)
}

// The open native dialog; pages may host several closed <dialog> elements.
function openDialog(page: Page) {
  return page.locator('dialog:visible')
}

test.beforeAll(async () => {
  await waitServerReady()
})

// Serial: steps share module state. Retries stay at 0 for this file — a retried
// step would re-run without the state its predecessors set up.
test.describe.configure({ mode: 'serial', retries: 0 })

test.describe('main scenario (issue #18)', () => {
  test('teacher registers, creates a class and manages the invite code', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    teacher = await registerUser(page, 'teacher')

    await expect(page).toHaveURL(/\/teacher$/)
    await expect(page.locator('[data-dashboard-stats]')).toBeVisible()
    await expectNoHorizontalOverflow(page)

    className = `E2E třída ${Date.now()}`
    await page.goto('/teacher/classes')
    await waitForApp(page)
    await page.locator('[data-desktop-new-class]').click()
    const dialog = openDialog(page)
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('h2')).toHaveText('Nová třída')
    await dialog.locator('[data-new-class-form] input').nth(0).fill(className)
    await dialog.locator('[data-new-class-form] input').nth(1).fill('Kybernetika a robotika')
    await dialog.locator('[data-new-class-form] input').nth(2).fill('2099/2100')
    await dialog.locator('[data-new-class-form] button[type="submit"]').click()

    await page.waitForURL(new RegExp(`/teacher/classes/${UUID_PATTERN}`))
    classId = new URL(page.url()).pathname.split('/').pop()!
    await waitForApp(page)
    await expect(page.locator('aside h1')).toHaveText(className)
    const inviteCode = page.locator('[data-invite-code]')
    joinCode = (await inviteCode.textContent())?.trim() ?? ''
    // JOIN_CODE_LENGTH (shared/utils/classes.ts) is a fixed invariant, not a range.
    expect(joinCode).toMatch(/^[A-Z0-9]{8}$/)

    // Persistence: the class and its code survive a reload.
    await page.reload()
    await waitForApp(page)
    await expect(page.locator('aside h1')).toHaveText(className)
    await expect(inviteCode).toHaveText(joinCode)
    await expectNoHorizontalOverflow(page)

    // Copy to clipboard, then rotate the code.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.locator('[data-copy-code]').click()
    await expect(page.locator('[data-invite-card] [role="status"]')).toHaveText(
      'Zkopírováno do schránky',
    )
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(joinCode)

    await page.locator('[data-rotate-code]').click()
    const rotateDialog = openDialog(page)
    await expect(rotateDialog.locator('h2')).toHaveText('Vygenerovat nový přístupový kód?')
    await rotateDialog.locator('[data-rotate-confirm-submit]').click()
    await expect(rotateDialog).toBeHidden()
    const rotatedCode = (await inviteCode.textContent())?.trim() ?? ''
    expect(rotatedCode).not.toBe(joinCode)
    joinCode = rotatedCode

    // Disable joining by code; the student step exercises the failure path.
    // The edit dialog mounts a second switch with the same hook.
    const toggle = page.locator('[data-invite-card] [data-toggle-join-code]')
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    errors.expectNoErrors()
  })

  test('student joins with the code; wrong and disabled codes fail', async ({
    page,
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page, [/status of 404/, /status of 409/])
    await primeLocale(page)
    student = await registerUser(page, 'student')
    await expect(page).toHaveURL(/\/student$/)

    const joinForm = page.locator('[data-join-form]')
    const joinSubmit = joinForm.locator('button[type="submit"]')
    const joinAlert = joinForm.locator('[role="alert"]')

    await page.goto('/join')
    await waitForApp(page)

    // Wrong code → 404 with a readable message (8 chars: shorter fails validation).
    await page.locator('#join-code').fill('ZZZZZZZZ')
    await joinSubmit.click()
    await expect(joinAlert).toHaveText('Kód třídy nebyl nalezen. Zkontrolujte ho, prosím.')
    await expect(page).toHaveURL(/\/join$/)

    // Code disabled by the teacher → 409.
    await page.locator('#join-code').fill(joinCode)
    await joinSubmit.click()
    await expect(joinAlert).toHaveText(
      'Připojení se nezdařilo – kód je vypnutý, třída je archivovaná, nebo už jste členem třídy.',
    )

    // The teacher re-enables joining in a second context.
    const teacherContext = await browser.newContext({ baseURL: BASE_URL, locale: 'cs-CZ' })
    const teacherPage = await teacherContext.newPage()
    await login(teacherPage, teacher!.email, teacher!.password)
    await teacherPage.goto(`/teacher/classes/${classId}`)
    await waitForApp(teacherPage)
    const toggle = teacherPage.locator('[data-invite-card] [data-toggle-join-code]')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await teacherContext.close()

    // Now the join succeeds and lands on the student dashboard.
    await page.locator('#join-code').fill(joinCode)
    await joinSubmit.click()
    await page.waitForURL(/\/student$/)
    await waitForApp(page)
    await expect(page.locator('[data-app-sidebar]')).toContainText(student!.name)

    // Rejoining as an active member → 409.
    await page.goto('/join')
    await waitForApp(page)
    await page.locator('#join-code').fill(joinCode)
    await joinSubmit.click()
    await expect(joinAlert).toHaveText(
      'Připojení se nezdařilo – kód je vypnutý, třída je archivovaná, nebo už jste členem třídy.',
    )

    errors.expectNoErrors()
  })

  test('teacher creates an assignment with criteria; a sum mismatch is rejected', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    // No 400 noise entry: the create path validates the criteria sum client-side,
    // so a sum mismatch never reaches the API.
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)
    await expect(page).toHaveURL(/\/teacher$/)

    assignmentTitle = `E2E scénář ${Date.now()}`
    await page.locator('[data-new-assignment]').click()
    const dialog = openDialog(page)
    await expect(dialog).toBeVisible()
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
    const row = dialog.locator('[data-criteria-editor] ol li')
    await expect(row).toHaveCount(1)
    await row.locator('input[type="text"]').fill('Úloha 1')
    await row.locator('input[type="number"]').fill('4')
    await row.locator('textarea').fill('Správný postup i výsledek.')
    await expect(dialog.locator('[data-criteria-sum]')).toHaveText('Součet 4 z 10 bodů')

    // Failure path: criteria must sum to the assignment maximum.
    await dialog.getByRole('button', { name: 'Vytvořit zadání' }).click()
    await expect(
      dialog.locator('[data-criteria-editor] p', { hasText: 'Součet bodů kritérií' }),
    ).toBeVisible()
    await expect(page).toHaveURL(/\/teacher$/)

    // Fix the sum and create for real.
    await row.locator('input[type="number"]').fill('10')
    await expect(dialog.locator('[data-criteria-sum]')).toHaveText('Součet 10 z 10 bodů')
    await dialog.getByRole('button', { name: 'Vytvořit zadání' }).click()

    await page.waitForURL(new RegExp(`/teacher/assignments/${UUID_PATTERN}`))
    assignmentId = new URL(page.url()).pathname.split('/').pop()!
    await waitForApp(page)
    await expect(page.locator('[data-assignment-title]')).toHaveText(assignmentTitle)
    await expect(page.locator('[data-assignment-status]')).toHaveText('Aktivní')
    const criteria = page.locator('[data-assignment-criteria] li')
    await expect(criteria).toHaveCount(1)
    await expect(criteria.first()).toContainText('Úloha 1')
    await expectNoHorizontalOverflow(page)

    // Persistence after reload and visibility on the teacher dashboard.
    await page.reload()
    await waitForApp(page)
    await expect(page.locator('[data-assignment-title]')).toHaveText(assignmentTitle)

    await page.goto('/teacher')
    await waitForApp(page)
    await expect(page.locator('[data-assignment-grid]')).toContainText(assignmentTitle)

    errors.expectNoErrors()
  })

  test('teacher uploads work; wrong type and oversize files are rejected', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page)
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)
    await page.goto(`/teacher/assignments/${assignmentId}`)
    await waitForApp(page)

    await page.locator('[data-upload-work]').click()
    const dialog = openDialog(page)
    await expect(dialog).toBeVisible()

    // Wrong type → client-side rejection before any request.
    await page.locator('#upload-work-files').setInputFiles({
      name: 'prace.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('jen text'),
    })
    await dialog.locator('[data-upload-submit]').click()
    await expect(dialog.locator('[data-upload-error]')).toHaveText(
      'Nepodporovaný typ souboru. Povoleny jsou JPEG, PNG, WebP a PDF.',
    )

    // Oversize → client-side rejection with the configured limit. #82 formats the
    // byte count with cs grouping, so compare whitespace-insensitively.
    await page.locator('#upload-work-files').setInputFiles({
      name: 'velka.png',
      mimeType: 'image/png',
      buffer: Buffer.concat([PNG_MAGIC, Buffer.alloc(MAX_UPLOAD_BYTES)]),
    })
    await dialog.locator('[data-upload-submit]').click()
    await expect
      .poll(async () =>
        (await dialog.locator('[data-upload-error]').textContent())?.replace(/\s+/g, ''),
      )
      .toContain(`${MAX_UPLOAD_BYTES}bajtů`)

    // A valid PNG uploads and appears with the `uploaded` status.
    await page.locator('#upload-work-files').setInputFiles({
      name: 'prace.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    })
    await dialog.locator('[data-upload-submit]').click()
    await expect(dialog).toBeHidden()

    const row = page.locator('[data-submission-row]')
    await expect(row).toHaveCount(1)
    await expect(row.locator('[data-status-chip]')).toHaveText('Nahráno')
    await expect(row.locator('[data-student-name]')).toHaveText('Bez přiřazení')
    await expect(row.locator('[data-submission-file]')).toContainText('prace.png')
    await expectNoHorizontalOverflow(page)

    const list = await page.request.get(`/api/assignments/${assignmentId}/submissions`)
    const { items } = (await list.json()) as { items: { id: string }[] }
    expect(items).toHaveLength(1)

    // Persistence after reload.
    await page.reload()
    await waitForApp(page)
    await expect(page.locator('[data-submission-row]')).toHaveCount(1)

    errors.expectNoErrors()
  })

  test('teacher assigns the submission to the student; a second assignment conflicts', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page, [/status of 409/])
    await primeLocale(page)
    await login(page, teacher!.email, teacher!.password)
    await page.goto(`/teacher/assignments/${assignmentId}`)
    await waitForApp(page)

    // Assign the uploaded submission to the joined student.
    const row = page.locator('[data-submission-row]')
    await row.locator('[data-assign-submission]').click()
    const dialog = openDialog(page)
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('h2')).toHaveText('Přiřadit práci žákovi')
    await dialog.locator('#assign-student').click()
    await dialog.locator('[role="option"]', { hasText: student!.name }).click()
    await dialog.locator('[data-assign-submit]').click()
    await expect(dialog).toBeHidden()
    await expect(row.locator('[data-student-name]')).toHaveText(student!.name)
    await expect(row.locator('[data-assign-submission]')).toHaveCount(0)

    // Conflict: assigning another submission of the same class to the same student
    // violates the unique membership index → 409.
    await page.locator('[data-upload-work]').click()
    const uploadDialog = openDialog(page)
    await uploadDialog.locator('#upload-work-files').setInputFiles({
      name: 'prace-2.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    })
    await uploadDialog.locator('[data-upload-submit]').click()
    await expect(uploadDialog).toBeHidden()

    const secondRow = page.locator('[data-submission-row]', { hasText: 'prace-2.png' })
    await secondRow.locator('[data-assign-submission]').click()
    const assignDialog = openDialog(page)
    await assignDialog.locator('#assign-student').click()
    await assignDialog.locator('[role="option"]', { hasText: student!.name }).click()
    await assignDialog.locator('[data-assign-submit]').click()
    await expect(assignDialog.locator('[data-assign-error]')).toHaveText('Neplatná změna stavu.')
    await assignDialog.getByRole('button', { name: 'Zrušit' }).click()

    // Persistence: the assignment survives a reload.
    await page.reload()
    await waitForApp(page)
    const assignedRow = page.locator('[data-submission-row]', { hasText: 'prace.png' }).first()
    await expect(assignedRow.locator('[data-student-name]')).toHaveText(student!.name)

    errors.expectNoErrors()
  })

  test('authorization: students stay out of teacher areas; foreign classes are hidden', async ({
    page,
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the desktop layout is covered here')
    const errors = trackErrors(page, [/status of 403/, /status of 404/])
    await primeLocale(page)
    await login(page, student!.email, student!.password)
    await expect(page).toHaveURL(/\/student$/)

    // Direct navigation to a teacher page redirects to the student dashboard.
    await page.goto(`/teacher/classes/${classId}`)
    await page.waitForURL(/\/student$/)
    await expect(page.locator('[data-app-sidebar]')).toContainText('Žák')
    await page.goto('/teacher')
    await page.waitForURL(/\/student$/)

    // The teacher API rejects the student session.
    const forbidden = await page.request.post('/api/classes', {
      data: { name: 'Cizí třída', subject: 'Matematika', schoolYear: '2024/25' },
    })
    expect(forbidden.status()).toBe(403)

    // Another teacher sees no trace of the class.
    const otherContext = await browser.newContext({ baseURL: BASE_URL, locale: 'cs-CZ' })
    const otherPage = await otherContext.newPage()
    await primeLocale(otherPage)
    await registerUser(otherPage, 'teacher')
    await otherPage.goto('/teacher/classes')
    await waitForApp(otherPage)
    await expect(otherPage.locator('[data-classes-empty]')).toBeVisible()
    await otherPage.goto(`/teacher/classes/${classId}`)
    await waitForApp(otherPage)
    await expect(otherPage.locator('[role="alert"]').first()).toHaveText('Nenalezeno.')
    await otherContext.close()

    errors.expectNoErrors()
  })

  test('mobile smoke: teacher registers and reaches the dashboard', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'mobile viewport only')
    const errors = trackErrors(page)
    await primeLocale(page)
    await registerUser(page, 'teacher')

    await expect(page).toHaveURL(/\/teacher$/)
    await expect(page.locator('[data-mobile-dashboard-stats]')).toBeVisible()
    await expect(page.locator('[data-bottom-nav]')).toBeVisible()

    errors.expectNoErrors()
  })
})
