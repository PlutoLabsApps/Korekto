import { describe, expect, it } from 'vitest'
import {
  createBulkAssignSubmissionsSchema,
  getSubmissionBatchLimits,
  MAX_SUBMISSION_BATCH_FILES,
  MAX_SUBMISSION_BATCH_SIZE_BYTES,
  MAX_SUBMISSION_FILE_SIZE_BYTES,
} from '../../shared/utils/submissions'

function uuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
}

function assignments(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    submissionId: uuid(index),
    studentId: uuid(index + count),
  }))
}

describe('submission batch limits', () => {
  it('defaults to 50 files and derives the 500 MiB total cap', () => {
    expect(MAX_SUBMISSION_BATCH_FILES).toBe(50)
    expect(MAX_SUBMISSION_BATCH_SIZE_BYTES).toBe(500 * 1024 * 1024)
    expect(getSubmissionBatchLimits()).toEqual({
      maxBatchFiles: 50,
      maxBatchSizeBytes: 50 * MAX_SUBMISSION_FILE_SIZE_BYTES,
    })
  })

  it('accepts a configured positive integer, including an environment string', () => {
    expect(getSubmissionBatchLimits('2')).toEqual({
      maxBatchFiles: 2,
      maxBatchSizeBytes: 2 * MAX_SUBMISSION_FILE_SIZE_BYTES,
    })
  })

  it.each([0, -1, 1.5, 'not-a-number', null])('rejects invalid configured limit %s', (value) => {
    expect(() => getSubmissionBatchLimits(value)).toThrow(
      'NUXT_PUBLIC_SUBMISSIONS_MAX_BATCH_FILES must be a positive integer',
    )
  })

  it('applies the configured limit to bulk assignment validation', () => {
    const schema = createBulkAssignSubmissionsSchema(2)
    expect(schema.safeParse({ assignments: assignments(2) }).success).toBe(true)
    const result = schema.safeParse({ assignments: assignments(3) })
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('validation.submissionBulkMax')
  })

  it('accepts 50 distinct assignments with the default schema', () => {
    const schema = createBulkAssignSubmissionsSchema()
    expect(schema.safeParse({ assignments: assignments(50) }).success).toBe(true)
  })
})
