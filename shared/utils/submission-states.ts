import { z } from 'zod'

export const SUBMISSION_STATUSES = [
  'uploaded',
  'queued',
  'processing',
  'failed',
  'needs_review',
  'approved',
  'rejected',
  'published',
] as const

export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number]
export const submissionStatusSchema = z.enum(SUBMISSION_STATUSES)

export const SUBMISSION_DISPLAY_GROUPS = ['in_progress', 'needs_review', 'published'] as const
export type SubmissionDisplayGroup = (typeof SUBMISSION_DISPLAY_GROUPS)[number]

export const GRADING_JOB_STATUSES = [
  'pending',
  'running',
  'completed',
  'failed',
  'dead_letter',
] as const

export type GradingJobStatus = (typeof GRADING_JOB_STATUSES)[number]

export const SUBMISSION_REJECTION_CODES = [
  'file_quality',
  'wrong_assignment',
  'evaluation',
] as const
export type SubmissionRejectionCode = (typeof SUBMISSION_REJECTION_CODES)[number]

export const APPEAL_STATUSES = ['open', 'under_review', 'accepted', 'dismissed'] as const
export type AppealStatus = (typeof APPEAL_STATUSES)[number]

export const ALLOWED_SUBMISSION_TRANSITIONS: Record<SubmissionStatus, readonly SubmissionStatus[]> =
  {
    uploaded: ['queued', 'needs_review'],
    queued: ['processing'],
    processing: ['needs_review', 'failed'],
    failed: ['queued', 'needs_review'],
    needs_review: ['queued', 'approved', 'rejected'],
    approved: ['needs_review', 'rejected', 'published'],
    rejected: ['queued', 'needs_review'],
    published: ['needs_review'],
  }

export const ALLOWED_GRADING_JOB_TRANSITIONS: Record<
  GradingJobStatus,
  readonly GradingJobStatus[]
> = {
  pending: ['running', 'failed'],
  running: ['pending', 'completed', 'failed', 'dead_letter'],
  failed: [],
  completed: [],
  dead_letter: [],
}

export const ALLOWED_APPEAL_TRANSITIONS: Record<AppealStatus, readonly AppealStatus[]> = {
  open: ['under_review'],
  under_review: ['accepted', 'dismissed'],
  accepted: [],
  dismissed: [],
}

export function canTransitionSubmissionStatus(
  from: SubmissionStatus,
  to: SubmissionStatus,
): boolean {
  return ALLOWED_SUBMISSION_TRANSITIONS[from].includes(to)
}

export function canTransitionGradingJobStatus(
  from: GradingJobStatus,
  to: GradingJobStatus,
): boolean {
  return ALLOWED_GRADING_JOB_TRANSITIONS[from].includes(to)
}

export function canTransitionAppealStatus(from: AppealStatus, to: AppealStatus): boolean {
  return ALLOWED_APPEAL_TRANSITIONS[from].includes(to)
}

export function toSubmissionDisplayGroup(status: SubmissionStatus): SubmissionDisplayGroup {
  switch (status) {
    case 'uploaded':
    case 'queued':
    case 'processing':
      return 'in_progress'
    case 'failed':
    case 'needs_review':
    case 'approved':
    case 'rejected':
      return 'needs_review'
    case 'published':
      return 'published'
  }
}
