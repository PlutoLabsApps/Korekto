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

export const SUBMISSION_DISPLAY_GROUPS = ['processing', 'needsReview', 'published'] as const
export type SubmissionDisplayGroup = (typeof SUBMISSION_DISPLAY_GROUPS)[number]

export const GRADING_JOB_STATUSES = [
  'pending',
  'running',
  'completed',
  'failed',
  'dead_letter',
] as const

export type GradingJobStatus = (typeof GRADING_JOB_STATUSES)[number]

export const EVALUATION_DECISIONS = ['pending', 'approved', 'rejected'] as const
export type EvaluationDecision = (typeof EVALUATION_DECISIONS)[number]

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
  pending: ['running'],
  running: ['completed', 'failed', 'dead_letter'],
  failed: ['pending', 'dead_letter'],
  completed: [],
  dead_letter: [],
}

export const ALLOWED_APPEAL_TRANSITIONS: Record<AppealStatus, readonly AppealStatus[]> = {
  open: ['under_review', 'accepted', 'dismissed'],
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
      return 'processing'
    case 'failed':
    case 'needs_review':
    case 'approved':
    case 'rejected':
      return 'needsReview'
    case 'published':
      return 'published'
  }
}
