import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { createApp, send, setResponseStatus, toWebHandler, type EventHandler } from 'h3'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import runsGet from '../../../server/api/dev/visual-review/runs/index.get'
import runsPost from '../../../server/api/dev/visual-review/runs/index.post'
import runGet from '../../../server/api/dev/visual-review/runs/[runId].get'
import runDelete from '../../../server/api/dev/visual-review/runs/[runId].delete'
import decisionPost from '../../../server/api/dev/visual-review/screenshots/[screenshotId]/decision.post'
import screenshotImageGet from '../../../server/api/dev/visual-review/screenshots/[screenshotId]/image.get'
import comparisonPost from '../../../server/api/dev/visual-review/comparisons/index.post'
import comparisonGet from '../../../server/api/dev/visual-review/comparisons/[comparisonId].get'
import comparisonImageGet from '../../../server/api/dev/visual-review/comparisons/[comparisonId]/image.get'
import { eq, inArray } from 'drizzle-orm'
import { visualReviewApprovals, visualReviewRuns, users } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import { encodePng } from '../../../server/utils/visual-review/png'
import type { ObjectStorage } from '../../../server/utils/object-storage'

const { runtimeConfig, getUserSession, clearUserSession } = vi.hoisted(() => ({
  runtimeConfig: { visualReview: { enabled: false, bucket: '' } },
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))

mockNuxtImport('useRuntimeConfig', (original) => () => ({
  ...original(),
  visualReview: runtimeConfig.visualReview,
}))

vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))

const storageObjects = new Map<string, Uint8Array>()
const storage: ObjectStorage = {
  upload: async (input) => {
    storageObjects.set(input.key, input.body as Uint8Array)
    return { key: input.key }
  },
  download: async (key) => {
    const object = storageObjects.get(key)
    if (!object) throw new Error(`NoSuchKey: ${key}`)
    return object
  },
  remove: async (key) => {
    storageObjects.delete(key)
  },
  exists: async (key) => storageObjects.has(key),
  getSignedDownloadUrl: async (key) => `https://storage.test/${key}`,
  getSignedUploadUrl: async (input) => `https://storage.test/${input.key}`,
}

vi.mock('../../../server/utils/visual-review/storage', () => ({
  useVisualReviewStorage: () => storage,
}))

async function callJson(
  handler: EventHandler,
  payload: unknown,
  { method = 'POST', params = {} }: { method?: string; params?: Record<string, string> } = {},
) {
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, (error as { statusCode?: number }).statusCode ?? 500)
      return send(
        event,
        JSON.stringify({
          statusCode: (error as { statusCode?: number }).statusCode ?? 500,
          message: (error as Error).message,
        }),
        'application/json',
      )
    },
  })
    .use((event) => {
      if (Object.keys(params).length > 0) {
        event.context.params = { ...event.context.params, ...params }
      }
    })
    .use(handler)
  const response = await toWebHandler(app)(
    new Request('http://localhost/', {
      method,
      headers: { 'content-type': 'application/json' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    }),
  )
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

async function callRaw(handler: EventHandler, params: Record<string, string>) {
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, (error as { statusCode?: number }).statusCode ?? 500)
      return send(event, JSON.stringify({ message: (error as Error).message }), 'application/json')
    },
  })
    .use((event) => {
      event.context.params = { ...event.context.params, ...params }
    })
    .use(handler)
  const response = await toWebHandler(app)(new Request('http://localhost/', { method: 'GET' }))
  return { status: response.status, bytes: new Uint8Array(await response.arrayBuffer()) }
}

function screenshotPng(differing: boolean): Uint8Array {
  const pixels = new Uint8Array(16)
  for (let i = 0; i < 4; i++) {
    pixels[i * 4] = 0
    pixels[i * 4 + 1] = 0
    pixels[i * 4 + 2] = 0
    pixels[i * 4 + 3] = 255
  }
  if (differing) {
    pixels[0] = 255
    pixels[1] = 0
    pixels[2] = 0
  }
  return encodePng(2, 2, pixels)
}

let teacherId: string
let studentId: string
let baselineRunId: string
let candidateRunId: string
let retryRunId: string

function asTeacher() {
  getUserSession.mockResolvedValue({
    user: { id: teacherId, name: 'Teacher', email: 'teacher@test.local', role: 'teacher' },
    secure: { sessionVersion: 1 },
  })
}

function asStudent() {
  getUserSession.mockResolvedValue({
    user: { id: studentId, name: 'Student', email: 'student@test.local', role: 'student' },
    secure: { sessionVersion: 1 },
  })
}

beforeAll(async () => {
  const db = useDb()
  const [teacher] = await db
    .insert(users)
    .values({
      email: `vr-teacher-${Date.now()}@test.local`,
      passwordHash: '$scrypt$stored',
      name: 'Teacher',
      role: 'teacher',
    })
    .returning()
  const [student] = await db
    .insert(users)
    .values({
      email: `vr-student-${Date.now()}@test.local`,
      passwordHash: '$scrypt$stored',
      name: 'Student',
      role: 'student',
    })
    .returning()
  if (!teacher || !student) throw new Error('Failed to seed visual review users')
  teacherId = teacher.id
  studentId = student.id
})

afterAll(async () => {
  if (teacherId || studentId) {
    await useDb()
      .delete(visualReviewApprovals)
      .where(inArray(visualReviewApprovals.actorId, [teacherId, studentId].filter(Boolean)))
      .catch(() => {})
  }
  if (baselineRunId || candidateRunId || retryRunId) {
    await useDb()
      .delete(visualReviewRuns)
      .where(
        inArray(
          visualReviewRuns.id,
          [baselineRunId, candidateRunId, retryRunId].filter(Boolean) as string[],
        ),
      )
      .catch(() => {})
  }
  if (teacherId || studentId) {
    await useDb()
      .delete(users)
      .where(inArray(users.id, [teacherId, studentId].filter(Boolean) as string[]))
      .catch(() => {})
  }
  await closeDb()
})

describe('visual review API', () => {
  beforeEach(() => {
    runtimeConfig.visualReview.enabled = false
    runtimeConfig.visualReview.bucket = ''
    storageObjects.clear()
    baselineRunId = ''
    candidateRunId = ''
    retryRunId = ''
  })

  it('answers 404 while disabled', async () => {
    asTeacher()
    const response = await callJson(runsGet, undefined, { method: 'GET' })
    expect(response.status).toBe(404)
  })

  it('forbids students when enabled', async () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    asStudent()
    const response = await callJson(runsGet, undefined, { method: 'GET' })
    expect(response.status).toBe(403)
  })

  it('rejects run registration for screenshots that are not in storage', async () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    asTeacher()
    const response = await callJson(runsPost, {
      label: 'Missing object run',
      source: 'ci',
      screenshots: [{ testId: 'auth/login', objectKey: 'screenshots/evil/login.png' }],
    })
    expect(response.status).toBe(422)
  })

  it('rejects invalid screenshot keys', async () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    asTeacher()
    const response = await callJson(runsPost, {
      label: 'Bad key run',
      source: 'ci',
      screenshots: [{ testId: 'auth/login', objectKey: 'uploads/login.png' }],
    })
    expect(response.status).toBe(400)
  })

  it('supports baseline and candidate runs, comparison, decisions and deletion', async () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    asTeacher()

    storageObjects.set('screenshots/baseline-run/login.png', screenshotPng(false))
    const baseline = await callJson(runsPost, {
      label: 'Baseline run',
      source: 'ci',
      screenshots: [{ testId: 'auth/login', objectKey: 'screenshots/baseline-run/login.png' }],
    })
    expect(baseline.status).toBe(201)
    baselineRunId = (baseline.body as { run: { id: string } }).run.id
    expect(baselineRunId).toBeTruthy()

    await new Promise((resolve) => setTimeout(resolve, 100))

    storageObjects.set('screenshots/candidate-run/login.png', screenshotPng(true))
    const candidate = await callJson(runsPost, {
      label: 'Candidate run',
      source: 'ci',
      screenshots: [{ testId: 'auth/login', objectKey: 'screenshots/candidate-run/login.png' }],
    })
    expect(candidate.status).toBe(201)
    candidateRunId = (candidate.body as { run: { id: string } }).run.id

    const listing = await callJson(runsGet, undefined, { method: 'GET' })
    expect(listing.status).toBe(200)
    expect((listing.body as { runs: unknown[] }).runs.length).toBeGreaterThanOrEqual(2)

    const unapprovedDetail = await callJson(runGet, undefined, {
      method: 'GET',
      params: { runId: candidateRunId },
    })
    expect(unapprovedDetail.status).toBe(200)
    const unapprovedBody = unapprovedDetail.body as {
      screenshots: { id: string; baselineScreenshotId: string | null }[]
    }
    expect(unapprovedBody.screenshots[0]?.baselineScreenshotId).toBeNull()
    const candidateScreenshotId = unapprovedBody.screenshots[0]!.id

    const baselineDetail = await callJson(runGet, undefined, {
      method: 'GET',
      params: { runId: baselineRunId },
    })
    expect(baselineDetail.status).toBe(200)
    const baselineBody = baselineDetail.body as { screenshots: { id: string }[] }
    const baselineScreenshotId = baselineBody.screenshots[0]!.id

    const explicitUnapproved = await callJson(comparisonPost, {
      candidateScreenshotId,
      baselineScreenshotId,
    })
    expect(explicitUnapproved.status).toBe(400)

    const baselineDecision = await callJson(
      decisionPost,
      { decision: 'approved' },
      { params: { screenshotId: baselineScreenshotId } },
    )
    expect(baselineDecision.status).toBe(200)

    const detail = await callJson(runGet, undefined, {
      method: 'GET',
      params: { runId: candidateRunId },
    })
    expect(detail.status).toBe(200)
    const detailBody = detail.body as {
      screenshots: { id: string; baselineScreenshotId: string | null }[]
    }
    expect(detailBody.screenshots[0]?.baselineScreenshotId).toBe(baselineScreenshotId)

    const image = await callRaw(screenshotImageGet, { screenshotId: candidateScreenshotId })
    expect(image.status).toBe(200)
    expect(image.bytes.length).toBeGreaterThan(0)

    const comparison = await callJson(comparisonPost, {
      candidateScreenshotId,
    })
    expect(comparison.status).toBe(201)
    const comparisonBody = comparison.body as {
      comparison: { id: string; differingPixels: number; diffRatio: number }
    }
    expect(comparisonBody.comparison.differingPixels).toBeGreaterThan(0)
    expect(comparisonBody.comparison.diffRatio).toBeGreaterThan(0)

    const comparisonLookup = await callJson(comparisonGet, undefined, {
      method: 'GET',
      params: { comparisonId: comparisonBody.comparison.id },
    })
    expect(comparisonLookup.status).toBe(200)

    const diffImage = await callRaw(comparisonImageGet, {
      comparisonId: comparisonBody.comparison.id,
    })
    expect(diffImage.status).toBe(200)
    expect(diffImage.bytes.length).toBeGreaterThan(0)

    const decision = await callJson(
      decisionPost,
      { decision: 'approved' },
      {
        params: { screenshotId: candidateScreenshotId },
      },
    )
    expect(decision.status).toBe(200)

    const afterDecision = await callJson(runGet, undefined, {
      method: 'GET',
      params: { runId: candidateRunId },
    })
    const afterBody = afterDecision.body as {
      screenshots: { latestDecision: { decision: string } | null }[]
    }
    expect(afterBody.screenshots[0]?.latestDecision?.decision).toBe('approved')

    const deletion = await callJson(runDelete, undefined, {
      method: 'DELETE',
      params: { runId: candidateRunId },
    })
    expect(deletion.status).toBe(204)
    expect(storageObjects.has('screenshots/candidate-run/login.png')).toBe(false)

    const deletedDetail = await callJson(runGet, undefined, {
      method: 'GET',
      params: { runId: candidateRunId },
    })
    expect(deletedDetail.status).toBe(404)

    const retainedApprovals = await useDb()
      .select()
      .from(visualReviewApprovals)
      .where(eq(visualReviewApprovals.actorId, teacherId))
    expect(
      retainedApprovals.some(
        (approval) =>
          approval.decision === 'approved' &&
          approval.screenshotId === null &&
          approval.runId === null,
      ),
    ).toBe(true)
  })

  it('retries object deletion before removing a run', async () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    asTeacher()
    storageObjects.set('screenshots/retry-run/login.png', screenshotPng(false))
    const created = await callJson(runsPost, {
      label: 'Retry deletion run',
      source: 'ci',
      screenshots: [{ testId: 'auth/login', objectKey: 'screenshots/retry-run/login.png' }],
    })
    expect(created.status).toBe(201)
    retryRunId = (created.body as { run: { id: string } }).run.id

    const originalRemove = storage.remove
    let removeAttempts = 0
    storage.remove = async (key: string) => {
      removeAttempts++
      if (removeAttempts === 1) throw new Error('transient storage failure')
      await originalRemove(key)
    }
    try {
      const deletion = await callJson(runDelete, undefined, {
        method: 'DELETE',
        params: { runId: retryRunId },
      })
      expect(deletion.status).toBe(204)
      expect(removeAttempts).toBeGreaterThan(1)
      expect(storageObjects.has('screenshots/retry-run/login.png')).toBe(false)
    } finally {
      storage.remove = originalRemove
    }
  })
})
