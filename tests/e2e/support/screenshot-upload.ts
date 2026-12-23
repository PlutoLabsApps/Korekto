import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page, TestInfo } from '@playwright/test'
import { createObjectStorage } from '../../../server/utils/object-storage-s3'

// UI-test screenshots (issue #94). Every capture is written locally under
// `test-results/ui-screenshots/<run-id>/<test-id>/`, which is gitignored.
// Upload to the Hetzner `ui-tests` bucket happens only when the operator
// explicitly opts in with `E2E_UI_TESTS_UPLOAD=1` AND supplies the full
// `UI_TESTS_OBJECT_STORAGE_*` credential set; otherwise the upload is
// skipped with a warning and the local copy is the only artifact. The
// dev-server / e2e S3-stub credentials are never reused here.

const UI_TESTS_BUCKET = 'ui-tests'

const runId = process.env.E2E_UI_TESTS_RUN_ID ?? randomUUID()
const commit = process.env.E2E_UI_TESTS_COMMIT ?? process.env.GITHUB_SHA ?? 'unknown'

let uploadDisabledWarned = false

function isUploadEnabled(): boolean {
  return (
    process.env.E2E_UI_TESTS_UPLOAD === '1' &&
    Boolean(process.env.UI_TESTS_OBJECT_STORAGE_ENDPOINT) &&
    Boolean(process.env.UI_TESTS_OBJECT_STORAGE_REGION) &&
    Boolean(process.env.UI_TESTS_OBJECT_STORAGE_ACCESS_KEY_ID) &&
    Boolean(process.env.UI_TESTS_OBJECT_STORAGE_SECRET_ACCESS_KEY)
  )
}

function sanitizeName(name: string): string {
  const slug = name
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
  return slug || 'screenshot'
}

export async function captureUiScreenshot(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const slug = sanitizeName(name)
  const screenshot = await page.screenshot({ fullPage: false })

  const localPath = join('test-results', 'ui-screenshots', runId, testInfo.testId, `${slug}.png`)
  await mkdir(join('test-results', 'ui-screenshots', runId, testInfo.testId), { recursive: true })
  await writeFile(localPath, screenshot)

  if (!isUploadEnabled()) {
    if (!uploadDisabledWarned) {
      uploadDisabledWarned = true
      console.warn(
        '[ui-screenshots] upload to the ui-tests bucket skipped: E2E_UI_TESTS_UPLOAD is not set to 1 with UI_TESTS_OBJECT_STORAGE_* credentials. Screenshot kept locally at test-results/ui-screenshots/.',
      )
    }
    return
  }

  try {
    await createObjectStorage({
      endpoint: process.env.UI_TESTS_OBJECT_STORAGE_ENDPOINT as string,
      region: process.env.UI_TESTS_OBJECT_STORAGE_REGION as string,
      bucket: UI_TESTS_BUCKET,
      accessKeyId: process.env.UI_TESTS_OBJECT_STORAGE_ACCESS_KEY_ID as string,
      secretAccessKey: process.env.UI_TESTS_OBJECT_STORAGE_SECRET_ACCESS_KEY as string,
    }).upload({
      key: `${runId}/${testInfo.testId}/${slug}.png`,
      body: screenshot,
      contentType: 'image/png',
      metadata: {
        run_id: runId,
        commit,
        test_id: testInfo.testId,
        test_title: testInfo.title,
        timestamp: new Date().toISOString(),
      },
    })
  } catch (error) {
    // The local copy above is the fallback artifact; a bucket outage must not
    // fail an otherwise green UI test.
    console.warn(
      `[ui-screenshots] upload to the ui-tests bucket failed (${error instanceof Error ? error.message : 'unknown error'}); screenshot kept locally at test-results/ui-screenshots/.`,
    )
  }
}
