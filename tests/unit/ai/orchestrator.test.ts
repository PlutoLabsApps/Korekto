import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import {
  AI_RAW_PAYLOAD_MAX_LENGTH,
  AI_UNCERTAIN_CONFIDENCE_THRESHOLD,
} from '../../../shared/utils/ai'
import { gradeSubmission } from '../../../server/utils/ai/orchestrator'
import { AiOutputError, AiProviderError } from '../../../server/utils/ai/errors'
import { createMockAiGradingProvider } from '../../../server/utils/ai/providers/mock'
import type {
  AiGradingInput,
  AiGradingProvider,
  AiGradingResult,
  AiProviderCapabilities,
} from '../../../server/utils/ai/types'
import {
  assignmentCriteria,
  ocrExtractions,
  submissionFiles,
  submissions,
} from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  cleanupSubmissionFixture,
  createStorageStub,
  seedSubmissionFixture,
  type StorageStub,
  type SubmissionFixture,
} from '../submissions/helpers'
import {
  gradingInputFixture,
  seedAiCriteria,
  seedAiSubmission,
  submissionStatus,
  type AiFixtureCriteria,
} from './helpers'

const storageStub: StorageStub = createStorageStub()
vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  useObjectStorage: () => storageStub.storage,
}))
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))

let fixture: SubmissionFixture
let criteria: AiFixtureCriteria
let submissionId: string

beforeEach(async () => {
  const db = useDb()
  storageStub.objects.clear()
  await db.delete(submissions).where(eq(submissions.assignmentId, fixture!.assignment.id))
  const seeded = await seedAiSubmission({
    assignmentId: fixture.assignment.id,
    uploadedById: fixture.teacher.id,
    criteria,
    storage: storageStub,
  })
  submissionId = seeded.submissionId
})

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
  criteria = await seedAiCriteria(fixture.assignment.id)
})

afterAll(async () => {
  // Suggestions RESTRICT criteria deletion; clear runs before the class cascade.
  await useDb().delete(submissions).where(eq(submissions.assignmentId, fixture!.assignment.id))
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})

function stubProvider(
  grade: (input: AiGradingInput) => Promise<AiGradingResult>,
  capabilities: AiProviderCapabilities = { grading: true, ocr: false, vision: false },
): AiGradingProvider {
  return {
    name: 'stub',
    model: 'stub-v1',
    capabilities,
    grade,
  }
}

async function rubricCriterionIds(): Promise<string[]> {
  const rows = await useDb().query.assignmentCriteria.findMany({
    where: eq(assignmentCriteria.assignmentId, fixture!.assignment.id),
  })
  return rows.map((row) => row.id)
}

// A schema-valid result covering the whole rubric (coverage is asserted now).
async function fullCoverageResult(
  overrides: {
    feedback?: string
    confidence?: number
    duplicate?: boolean
  } = {},
): Promise<AiGradingResult> {
  const [idA, idB] = await rubricCriterionIds()
  const confidence = overrides.confidence ?? 0.9
  const criteria = [
    { criterionId: idA!, name: 'A', maxPoints: 5, score: 1, feedback: 'fb', confidence },
    { criterionId: idB!, name: 'B', maxPoints: 5, score: 1, feedback: 'fb', confidence },
  ]
  return {
    provider: 'stub',
    model: 'stub-v1',
    recognizedText: null,
    overallFeedback: overrides.feedback ?? 'ok',
    criteria: overrides.duplicate ? [...criteria, { ...criteria[0]! }] : criteria,
    createdAt: new Date().toISOString(),
  }
}

describe('gradeSubmission orchestrator', () => {
  it('persists run and suggestions and moves uploaded to needs_review', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: createMockAiGradingProvider(),
    })
    expect(outcome.outcome).toBe('succeeded')
    if (outcome.outcome !== 'succeeded') return
    expect(outcome.run.version).toBe(1)
    expect(outcome.run.status).toBe('succeeded')
    expect(outcome.run.provider).toBe('mock')
    expect(outcome.run.errorCode).toBeNull()
    expect(outcome.run.rawPayload).toContain('"provider":"mock"')
    expect(outcome.suggestions).toHaveLength(2)
    expect(outcome.suggestions.every((s) => s.runId === outcome.run.id)).toBe(true)
    for (const suggestion of outcome.suggestions) {
      expect(suggestion.uncertaintyReason).toBe(suggestion.uncertain ? 'ai.lowConfidence' : null)
      expect(suggestion.suggestedPoints.toString()).toMatch(/^\d+(\.\d+)?$/)
    }
    expect(await submissionStatus(submissionId)).toBe('needs_review')
  })

  it('passes stored OCR text to the provider and stores it as recognized text', async () => {
    const db = useDb()
    const [file] = await db.query.submissionFiles.findMany({
      where: eq(submissionFiles.submissionId, submissionId),
    })
    await db.insert(ocrExtractions).values({
      submissionId,
      fileId: file!.id,
      objectKey: `submissions/ocr-${file!.id}.png`,
      text: 'OCR SEEDED TEXT',
      confidence: 91,
      engine: 'tesseract.js',
    })

    const mock = createMockAiGradingProvider()
    let captured: AiGradingInput | null = null
    const outcome = await gradeSubmission(submissionId, {
      provider: {
        ...mock,
        grade: async (input: AiGradingInput) => {
          captured = input
          return mock.grade(input)
        },
      },
    })
    expect(captured?.ocrText).toBe('OCR SEEDED TEXT')
    expect(outcome.outcome).toBe('succeeded')
    if (outcome.outcome !== 'succeeded') return
    expect(outcome.run.recognizedText).toBe('OCR SEEDED TEXT')
  })

  it('versions re-runs and keeps needs_review gradeable', async () => {
    const first = await gradeSubmission(submissionId, { provider: createMockAiGradingProvider() })
    const second = await gradeSubmission(submissionId, { provider: createMockAiGradingProvider() })
    expect(first.outcome).toBe('succeeded')
    expect(second.outcome).toBe('succeeded')
    if (first.outcome !== 'succeeded' || second.outcome !== 'succeeded') return
    expect(first.run.version).toBe(1)
    expect(second.run.version).toBe(2)
    expect(await submissionStatus(submissionId)).toBe('needs_review')
  })

  it('persists a failed run and leaves the status untouched when the provider fails', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => {
        throw new AiProviderError('errors.aiQuotaExceeded', 'stubbed quota failure')
      }),
    })
    expect(outcome.outcome).toBe('failed')
    if (outcome.outcome !== 'failed') return
    expect(outcome.error).toBeInstanceOf(AiProviderError)
    expect(outcome.error.code).toBe('errors.aiQuotaExceeded')
    expect(outcome.run.status).toBe('failed')
    expect(outcome.run.errorCode).toBe('errors.aiQuotaExceeded')
    expect(outcome.run.rawPayload).toContain('stubbed quota failure')
    expect(outcome.suggestions).toHaveLength(0)
    expect(await submissionStatus(submissionId)).toBe('uploaded')
  })

  it('maps malformed provider output to AiOutputError with a failed run', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => ({ criteria: [] }) as unknown as AiGradingResult),
    })
    expect(outcome.outcome).toBe('failed')
    if (outcome.outcome !== 'failed') return
    expect(outcome.error).toBeInstanceOf(AiOutputError)
    expect(outcome.error.code).toBe('errors.aiInvalidOutput')
    expect(outcome.run.status).toBe('failed')
    expect(outcome.run.rawPayload.length).toBeGreaterThan(0)
    expect(await submissionStatus(submissionId)).toBe('uploaded')
  })

  it('rejects results whose criteria do not belong to the rubric', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => {
        const input = gradingInputFixture()
        return {
          provider: 'stub',
          model: 'stub-v1',
          recognizedText: null,
          overallFeedback: 'ok',
          criteria: [
            {
              criterionId: input.criteria[0]!.criterionId,
              name: 'foreign',
              maxPoints: 5,
              score: 1,
              feedback: 'fb',
              confidence: 0.9,
            },
          ],
          createdAt: new Date().toISOString(),
        } satisfies AiGradingResult
      }),
    })
    expect(outcome.outcome).toBe('failed')
    if (outcome.outcome !== 'failed') return
    expect(outcome.error).toBeInstanceOf(AiOutputError)
  })

  it('size-caps the stored raw payload on succeeded runs', async () => {
    const [idA, idB] = await rubricCriterionIds()
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => ({
        provider: 'stub',
        model: 'stub-v1',
        recognizedText: null,
        overallFeedback: 'x'.repeat(AI_RAW_PAYLOAD_MAX_LENGTH * 2),
        criteria: [
          { criterionId: idA!, name: 'A', maxPoints: 5, score: 1, feedback: 'fb', confidence: 0.9 },
          { criterionId: idB!, name: 'B', maxPoints: 5, score: 1, feedback: 'fb', confidence: 0.9 },
        ],
        createdAt: new Date().toISOString(),
      })),
    })
    expect(outcome.outcome).toBe('succeeded')
    if (outcome.outcome !== 'succeeded') return
    expect(outcome.run.rawPayload).toHaveLength(AI_RAW_PAYLOAD_MAX_LENGTH)
  })

  it('flags uncertain suggestions below the confidence threshold', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => fullCoverageResult()),
    })
    expect(outcome.outcome).toBe('succeeded')
    if (outcome.outcome !== 'succeeded') return
    expect(outcome.suggestions).toHaveLength(2)
    expect(outcome.suggestions[0]!.uncertain).toBe(false)

    const [idA] = await rubricCriterionIds()
    const low = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => {
        const result = await fullCoverageResult()
        result.criteria[0] = {
          ...result.criteria[0]!,
          confidence: AI_UNCERTAIN_CONFIDENCE_THRESHOLD - 0.1,
        }
        return result
      }),
    })
    expect(low.outcome).toBe('succeeded')
    if (low.outcome !== 'succeeded') return
    expect(low.suggestions[0]!.criterionId).toBe(idA)
    expect(low.suggestions[0]!.uncertain).toBe(true)
    expect(low.suggestions[0]!.uncertaintyReason).toBe('ai.lowConfidence')
  })

  it('refuses submissions without confirmed files', async () => {
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
      withFile: false,
    })
    await expect(gradeSubmission(seeded.submissionId)).rejects.toMatchObject({
      statusCode: 400,
    })
  })

  it('refuses submissions that are not gradeable', async () => {
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
      status: 'queued',
    })
    await expect(gradeSubmission(seeded.submissionId)).rejects.toMatchObject({
      statusCode: 409,
    })
  })

  it('rejects a missing submission with 404', async () => {
    await expect(gradeSubmission(randomUUID())).rejects.toMatchObject({ statusCode: 404 })
  })

  it('persists a failed run with fallback identity when the provider config is broken', async () => {
    const outcome = await gradeSubmission(submissionId, {
      configOverrides: { provider: 'google', apiKey: '', model: '' },
    })
    expect(outcome.outcome).toBe('failed')
    if (outcome.outcome !== 'failed') return
    expect(outcome.error.code).toBe('errors.aiConfig')
    expect(outcome.run.status).toBe('failed')
    expect(outcome.run.errorCode).toBe('errors.aiConfig')
    expect(outcome.run.provider).toBe('google')
    expect(outcome.run.model).toBe('unknown')
    expect(await submissionStatus(submissionId)).toBe('uploaded')
  })

  it('rejects duplicate criterion ids in a provider result', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => fullCoverageResult({ duplicate: true })),
    })
    expect(outcome.outcome).toBe('failed')
    if (outcome.outcome !== 'failed') return
    expect(outcome.error).toBeInstanceOf(AiOutputError)
    expect(outcome.run.status).toBe('failed')
  })

  it('rejects a result that omits rubric criteria', async () => {
    const outcome = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => {
        const result = await fullCoverageResult()
        return { ...result, criteria: [result.criteria[0]!] }
      }),
    })
    expect(outcome.outcome).toBe('failed')
    if (outcome.outcome !== 'failed') return
    expect(outcome.error).toBeInstanceOf(AiOutputError)
  })

  it('skips page downloads when OCR text exists and the provider lacks vision', async () => {
    const db = useDb()
    const [file] = await db.query.submissionFiles.findMany({
      where: eq(submissionFiles.submissionId, submissionId),
    })
    await db.insert(ocrExtractions).values({
      submissionId,
      fileId: file!.id,
      objectKey: `submissions/ocr-${file!.id}.png`,
      text: 'OCR SEEDED TEXT',
      confidence: 90,
      engine: 'tesseract.js',
    })

    const withoutVision = vi.spyOn(storageStub.storage, 'download')
    const skipped = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => fullCoverageResult(), {
        grading: true,
        ocr: true,
        vision: false,
      }),
    })
    expect(skipped.outcome).toBe('succeeded')
    expect(withoutVision).not.toHaveBeenCalled()
    withoutVision.mockRestore()

    const withVision = vi.spyOn(storageStub.storage, 'download')
    const downloaded = await gradeSubmission(submissionId, {
      provider: stubProvider(async () => fullCoverageResult(), {
        grading: true,
        ocr: false,
        vision: true,
      }),
    })
    expect(downloaded.outcome).toBe('succeeded')
    expect(withVision).toHaveBeenCalled()
    withVision.mockRestore()
  })
})
