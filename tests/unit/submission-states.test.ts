// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ALLOWED_APPEAL_TRANSITIONS,
  ALLOWED_GRADING_JOB_TRANSITIONS,
  ALLOWED_SUBMISSION_TRANSITIONS,
  APPEAL_STATUSES,
  GRADING_JOB_STATUSES,
  SUBMISSION_STATUSES,
  canTransitionAppealStatus,
  canTransitionGradingJobStatus,
  canTransitionSubmissionStatus,
  toSubmissionDisplayGroup,
} from '../../shared/utils/submission-states'

describe('submission state machine', () => {
  it('allows valid submission transitions and blocks direct publishing without approval', () => {
    expect(canTransitionSubmissionStatus('uploaded', 'queued')).toBe(true)
    expect(canTransitionSubmissionStatus('queued', 'processing')).toBe(true)
    expect(canTransitionSubmissionStatus('processing', 'needs_review')).toBe(true)
    expect(canTransitionSubmissionStatus('needs_review', 'approved')).toBe(true)
    expect(canTransitionSubmissionStatus('approved', 'published')).toBe(true)
    expect(canTransitionSubmissionStatus('published', 'needs_review')).toBe(true)

    expect(canTransitionSubmissionStatus('uploaded', 'published')).toBe(false)
    expect(canTransitionSubmissionStatus('needs_review', 'published')).toBe(false)
    expect(canTransitionSubmissionStatus('rejected', 'published')).toBe(false)
    expect(canTransitionSubmissionStatus('failed', 'published')).toBe(false)
    expect(canTransitionSubmissionStatus('queued', 'approved')).toBe(false)
  })

  it('defines transition rules for every submission status', () => {
    expect(Object.keys(ALLOWED_SUBMISSION_TRANSITIONS).sort()).toEqual(
      [...SUBMISSION_STATUSES].sort(),
    )
    for (const status of SUBMISSION_STATUSES) {
      expect(canTransitionSubmissionStatus(status, status)).toBe(false)
    }
  })

  it('maps every submission status to a UI display group', () => {
    expect(toSubmissionDisplayGroup('uploaded')).toBe('processing')
    expect(toSubmissionDisplayGroup('queued')).toBe('processing')
    expect(toSubmissionDisplayGroup('processing')).toBe('processing')
    expect(toSubmissionDisplayGroup('failed')).toBe('needsReview')
    expect(toSubmissionDisplayGroup('needs_review')).toBe('needsReview')
    expect(toSubmissionDisplayGroup('approved')).toBe('needsReview')
    expect(toSubmissionDisplayGroup('rejected')).toBe('needsReview')
    expect(toSubmissionDisplayGroup('published')).toBe('published')
  })

  it('validates grading job and appeal transitions', () => {
    expect(Object.keys(ALLOWED_GRADING_JOB_TRANSITIONS).sort()).toEqual(
      [...GRADING_JOB_STATUSES].sort(),
    )
    expect(canTransitionGradingJobStatus('pending', 'running')).toBe(true)
    expect(canTransitionGradingJobStatus('running', 'completed')).toBe(true)
    expect(canTransitionGradingJobStatus('failed', 'pending')).toBe(true)
    expect(canTransitionGradingJobStatus('completed', 'pending')).toBe(false)
    expect(canTransitionGradingJobStatus('dead_letter', 'running')).toBe(false)

    expect(Object.keys(ALLOWED_APPEAL_TRANSITIONS).sort()).toEqual([...APPEAL_STATUSES].sort())
    expect(canTransitionAppealStatus('open', 'under_review')).toBe(true)
    expect(canTransitionAppealStatus('under_review', 'accepted')).toBe(true)
    expect(canTransitionAppealStatus('accepted', 'open')).toBe(false)
    expect(canTransitionAppealStatus('dismissed', 'accepted')).toBe(false)
  })
})
