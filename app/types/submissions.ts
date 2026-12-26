import type { SubmissionStatus } from '#shared/utils/submission-states'

export interface SubmissionFileDto {
  id: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  pageOrder: number
  confirmedAt: string | null
}

export interface SubmissionDto {
  id: string
  assignmentId: string
  studentId: string | null
  studentName: string | null
  status: SubmissionStatus
  publicationVersion: number
  createdAt: string
  updatedAt: string
  files: SubmissionFileDto[]
}

export interface SubmissionListResponse {
  items: SubmissionDto[]
  nextCursor: string | null
}

export interface ClassMemberDto {
  id: string
  studentId: string
  name: string
  email: string
  role: string
  status: 'active' | 'removed'
}

export type StudentIdentificationDecision =
  | 'auto_assigned'
  | 'needs_confirmation'
  | 'pending_created'
  | 'pending_reused'
  | 'no_name_found'
  | 'teacher_confirmed'
  | 'teacher_corrected'

export interface StudentIdentificationDto {
  id: string
  decision: StudentIdentificationDecision
  extractedName: string | null
  normalizedName: string | null
  matchedStudentId: string | null
  pendingStudentId: string | null
  previousStudentId: string | null
  confidence: number | null
  source: string | null
  provider: string | null
  model: string | null
  createdAt: string
}

export interface PendingStudentDto {
  id: string
  extractedName: string
  normalizedName: string
  confidence: number | null
  status: 'pending'
}

export interface StudentIdentificationDetail {
  submissionId: string
  studentId: string | null
  identification: StudentIdentificationDto | null
  pending: PendingStudentDto | null
  members: { id: string; name: string }[]
}
