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
