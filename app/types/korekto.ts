import type { UserRole } from '#shared/utils/auth'

export type { UserRole }
export type ChipTone = 'default' | 'success' | 'warning' | 'danger' | 'dark'

export type NavigationIcon =
  | 'dashboard'
  | 'assignments'
  | 'classes'
  | 'objections'
  | 'settings'
  | 'upload'
  | 'search'
  | 'notifications'
  | 'profile'

export interface NavigationItem {
  labelKey: string
  icon: NavigationIcon
  to?: string
}

export const teacherNavigation: NavigationItem[] = [
  { labelKey: 'nav.app.overview', icon: 'dashboard', to: '/teacher' },
  { labelKey: 'nav.app.assignments', icon: 'assignments', to: '/teacher/assignments' },
  { labelKey: 'nav.app.classes', icon: 'classes', to: '/teacher/classes' },
  { labelKey: 'nav.app.appeals', icon: 'objections', to: '/teacher/appeals' },
  { labelKey: 'nav.app.settings', icon: 'settings' },
]

export const studentNavigation: NavigationItem[] = [
  { labelKey: 'nav.app.results', icon: 'assignments', to: '/student' },
  { labelKey: 'nav.app.myClasses', icon: 'classes', to: '/student/classes' },
  { labelKey: 'nav.app.submitWork', icon: 'upload' },
  { labelKey: 'nav.app.settings', icon: 'settings' },
]

export const navigationByRole: Record<UserRole, NavigationItem[]> = {
  teacher: teacherNavigation,
  student: studentNavigation,
}

export interface AssignmentSummary {
  id: string
  title: string
  className: string
  // Design-only concept; the data model has no kind column (see docs/data-model.md §3.3).
  kind?: 'Test' | 'Domácí úkol'
  dueLabel: string
  dueDate: string
  submitted: number
  total: number
  closed?: boolean
  to?: string
}

export interface PendingReviewItem {
  id: string
  assignmentId: string
  studentName: string | null
  assignmentTitle: string
  className: string
  createdAt: string
  to: string
}

export interface StudentResult {
  id: string
  title: string
  subject: string
  className: string
  date: string
  shortDate: string
  points: number
  maxPoints: number
  status: 'published' | 'objection'
  statusLabel: string
  tone: ChipTone
  isNew?: boolean
  to?: string
}

export interface ObjectionFixture {
  title: string
  date: string
  statusLabel: string
  text: string
  note: string
}

export interface HistoryFixture {
  title: string
  date: string
  current?: boolean
}

export interface StudentResultDetail extends StudentResult {
  fileName: string
  publishedAt: string
  feedback: string
  mobileFeedback: string
  verifiedBy: string
  history: HistoryFixture[]
}

export interface ClassSummary {
  id: string
  name: string
  subject: string
  schoolYear: string
  studentCount: number
  activeAssignments: number
  code: string
  to?: string
}

export interface ClassAssignment {
  id: string
  title: string
  submitted: number
  total: number
  dateLabel: string
  statusLabel: string
  tone: ChipTone
  to?: string
}

// Classes API payloads (server DTOs); dates arrive as ISO strings.
export interface ApiClassSummary {
  id: string
  name: string
  subject: string
  schoolYear: string | null
  archivedAt: string | null
  studentCount: number
}

export interface ApiClassTeacher {
  id: string
  name: string
  email: string
  joinedAt: string
  isOwner: boolean
}

export interface ApiClassDetail {
  id: string
  name: string
  subject: string
  schoolYear: string | null
  joinCode: string
  joinCodeEnabled: boolean
  archivedAt: string | null
  teachers: ApiClassTeacher[]
}

export interface ApiClassMember {
  id: string
  studentId: string
  name: string
  email: string
  role: UserRole
  status: 'active' | 'removed'
  joinedAt: string
  removedAt: string | null
}

export interface ApiPendingStudent {
  id: string
  classId: string
  name: string
  status: 'pending' | 'linked' | 'removed'
  linkedStudentId: string | null
  linkedMemberId: string | null
  linkedAt: string | null
  removedAt: string | null
  createdAt: string
}
