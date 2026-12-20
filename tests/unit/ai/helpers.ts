import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import {
  aiCriterionSuggestions,
  aiGradingRuns,
  assignmentCriteria,
  submissionFiles,
  submissions,
  type AssignmentCriterion,
} from '../../../server/db/schema'
import { useDb } from '../../../server/utils/db'
import { submissionFileSha256 } from '../../../server/utils/submission-files'
import type { AiGradingInput } from '../../../server/utils/ai/types'
import type { StorageStub } from '../submissions/helpers'
import { syntheticPng } from '../submissions/helpers'

export interface AiFixtureCriteria {
  first: AssignmentCriterion
  second: AssignmentCriterion
}

// Rubric sums to the assignment maxPoints (10) like the assignments API enforces.
export async function seedAiCriteria(
  assignmentId: string,
  maxPoints = 5,
): Promise<AiFixtureCriteria> {
  const db = useDb()
  const [first] = await db
    .insert(assignmentCriteria)
    .values({ assignmentId, name: 'Úloha 1', maxPoints, position: 1 })
    .returning()
  const [second] = await db
    .insert(assignmentCriteria)
    .values({ assignmentId, name: 'Úloha 2', maxPoints, position: 2 })
    .returning()
  return { first: first!, second: second! }
}

export interface SeededSubmission {
  submissionId: string
  criteria: AiFixtureCriteria
}

export async function seedAiSubmission(options: {
  assignmentId: string
  uploadedById: string
  status?: (typeof submissions.$inferInsert)['status']
  studentId?: string | null
  withFile?: boolean
  criteria: AiFixtureCriteria
  storage: StorageStub
}): Promise<SeededSubmission> {
  const db = useDb()
  const [submission] = await db
    .insert(submissions)
    .values({
      assignmentId: options.assignmentId,
      uploadedById: options.uploadedById,
      studentId: options.studentId ?? null,
      status: options.status ?? 'uploaded',
    })
    .returning()

  if (options.withFile !== false) {
    const bytes = syntheticPng(24)
    const objectKey = `submissions/${randomUUID()}.png`
    options.storage.objects.set(objectKey, { body: bytes, contentType: 'image/png' })
    await db.insert(submissionFiles).values({
      submissionId: submission!.id,
      objectKey,
      originalFilename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: bytes.length,
      sha256: submissionFileSha256(bytes),
      confirmedAt: new Date(),
    })
  }
  return { submissionId: submission!.id, criteria: options.criteria }
}

export interface SeededRun {
  runId: string
  version: number
}

export async function seedAiRun(options: {
  submissionId: string
  version: number
  status?: 'succeeded' | 'failed'
  errorCode?: string | null
  suggestions?: { criterionId: string; points: number; uncertain?: boolean }[]
}): Promise<SeededRun> {
  const db = useDb()
  const [run] = await db
    .insert(aiGradingRuns)
    .values({
      submissionId: options.submissionId,
      version: options.version,
      provider: 'mock',
      model: 'mock-deterministic',
      status: options.status ?? 'succeeded',
      recognizedText: 'seeded text',
      overallFeedback: 'seeded feedback',
      errorCode: options.errorCode ?? null,
    })
    .returning()
  if (options.suggestions?.length) {
    await db.insert(aiCriterionSuggestions).values(
      options.suggestions.map((suggestion) => ({
        runId: run!.id,
        criterionId: suggestion.criterionId,
        suggestedPoints: suggestion.points,
        feedback: `seeded ${suggestion.points}`,
        uncertain: suggestion.uncertain ?? false,
        uncertaintyReason: suggestion.uncertain ? 'ai.lowConfidence' : null,
      })),
    )
  }
  return { runId: run!.id, version: run!.version }
}

export async function submissionStatus(submissionId: string): Promise<string | null> {
  const row = await useDb().query.submissions.findFirst({
    columns: { status: true },
    where: eq(submissions.id, submissionId),
  })
  return row?.status ?? null
}

// Minimal provider input for unit tests; ids are random so callers never
// collide across tests.
export function gradingInputFixture(overrides: Partial<AiGradingInput> = {}): AiGradingInput {
  return {
    assignmentTitle: 'Unit test',
    assignmentDescription: 'Solve and show your work.',
    gradingNotes: '',
    maxPoints: 10,
    criteria: [
      { criterionId: randomUUID(), name: 'C1', description: '', maxPoints: 5 },
      { criterionId: randomUUID(), name: 'C2', description: '', maxPoints: 5 },
    ],
    files: [
      {
        fileId: randomUUID(),
        originalFilename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 24,
        sha256: 'ab'.repeat(32),
        bytes: syntheticPng(24),
      },
    ],
    ocrText: null,
    ...overrides,
  }
}
