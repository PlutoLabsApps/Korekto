// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ALLOWED_APPEAL_TRANSITIONS,
  ALLOWED_GRADING_JOB_TRANSITIONS,
  ALLOWED_SUBMISSION_TRANSITIONS,
  SUBMISSION_STATUSES,
  canTransitionAppealStatus,
  canTransitionGradingJobStatus,
  canTransitionSubmissionStatus,
  submissionStatusSchema,
  toSubmissionDisplayGroup,
} from '../../shared/utils/submission-states'

describe('submission state machine', () => {
  it('pins every allowed submission transition', () => {
    expect(ALLOWED_SUBMISSION_TRANSITIONS).toEqual({
      uploaded: ['queued', 'needs_review'],
      queued: ['processing'],
      processing: ['needs_review', 'failed'],
      failed: ['queued', 'needs_review'],
      needs_review: ['queued', 'approved', 'rejected'],
      approved: ['needs_review', 'rejected', 'published'],
      rejected: ['queued', 'needs_review'],
      published: ['needs_review'],
    })
  })

  it('makes every submission status reachable from uploaded', () => {
    const reachable = new Set<(typeof SUBMISSION_STATUSES)[number]>(['uploaded'])
    const queue = ['uploaded' as const]

    while (queue.length > 0) {
      const status = queue.shift()!
      for (const next of ALLOWED_SUBMISSION_TRANSITIONS[status]) {
        if (!reachable.has(next)) {
          reachable.add(next)
          queue.push(next)
        }
      }
    }

    expect([...reachable].sort()).toEqual([...SUBMISSION_STATUSES].sort())
  })

  it('blocks direct publishing without approval and self-transitions', () => {
    expect(canTransitionSubmissionStatus('approved', 'published')).toBe(true)
    expect(canTransitionSubmissionStatus('uploaded', 'published')).toBe(false)
    expect(canTransitionSubmissionStatus('needs_review', 'published')).toBe(false)

    for (const status of SUBMISSION_STATUSES) {
      expect(canTransitionSubmissionStatus(status, status)).toBe(false)
    }
  })

  it('validates submission status filters with the shared schema', () => {
    for (const status of SUBMISSION_STATUSES) {
      expect(submissionStatusSchema.safeParse(status).success).toBe(true)
    }
    expect(submissionStatusSchema.safeParse('pubished').success).toBe(false)
  })

  it('maps every submission status to a distinct UI display-group namespace', () => {
    const expectedGroups = {
      uploaded: 'in_progress',
      queued: 'in_progress',
      processing: 'in_progress',
      failed: 'needs_review',
      needs_review: 'needs_review',
      approved: 'needs_review',
      rejected: 'needs_review',
      published: 'published',
    } as const

    for (const status of SUBMISSION_STATUSES) {
      expect(toSubmissionDisplayGroup(status)).toBe(expectedGroups[status])
    }
  })

  it('pins grading job transitions including validation failure and scheduled retries', () => {
    expect(ALLOWED_GRADING_JOB_TRANSITIONS).toEqual({
      pending: ['running', 'failed'],
      running: ['pending', 'completed', 'failed', 'dead_letter'],
      failed: [],
      completed: [],
      dead_letter: [],
    })

    expect(canTransitionGradingJobStatus('pending', 'failed')).toBe(true)
    expect(canTransitionGradingJobStatus('running', 'pending')).toBe(true)
    expect(canTransitionGradingJobStatus('failed', 'pending')).toBe(false)
    expect(canTransitionGradingJobStatus('dead_letter', 'running')).toBe(false)
  })

  it('pins appeal transitions and requires teacher review before resolution', () => {
    expect(ALLOWED_APPEAL_TRANSITIONS).toEqual({
      open: ['under_review'],
      under_review: ['accepted', 'dismissed'],
      accepted: [],
      dismissed: [],
    })

    expect(canTransitionAppealStatus('open', 'accepted')).toBe(false)
    expect(canTransitionAppealStatus('under_review', 'accepted')).toBe(true)
    expect(canTransitionAppealStatus('accepted', 'open')).toBe(false)
    expect(canTransitionAppealStatus('dismissed', 'accepted')).toBe(false)

    const statuses = ['open', 'under_review', 'accepted', 'dismissed'] as const
    for (const from of statuses) {
      for (const to of statuses) {
        expect(canTransitionAppealStatus(from, to)).toBe(
          ALLOWED_APPEAL_TRANSITIONS[from].includes(to),
          `${from} -> ${to}`,
        )
      }
    }
    for (const status of statuses) {
      expect(canTransitionAppealStatus(status, status)).toBe(false)
    }
  })
})
