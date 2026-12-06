export type UserRole = 'teacher' | 'student'
export type ChipTone = 'default' | 'success' | 'warning' | 'danger' | 'dark'

export interface UserFixture {
  name: string
  initials: string
  roleLabel: string
}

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
  label: string
  icon: NavigationIcon
  to?: string
}

export const teacherNavigation: NavigationItem[] = [
  { label: 'Přehled', icon: 'dashboard', to: '/teacher' },
  {
    label: 'Zadání',
    icon: 'assignments',
    to: '/teacher/assignments/pythagorova-veta',
  },
  { label: 'Třídy', icon: 'classes', to: '/teacher/classes' },
  { label: 'Námitky', icon: 'objections' },
  { label: 'Nastavení', icon: 'settings' },
]

export const studentNavigation: NavigationItem[] = [
  { label: 'Výsledky', icon: 'assignments', to: '/student' },
  { label: 'Moje třídy', icon: 'classes' },
  { label: 'Odevzdat práci', icon: 'upload' },
  { label: 'Nastavení', icon: 'settings' },
]

export const navigationByRole: Record<UserRole, NavigationItem[]> = {
  teacher: teacherNavigation,
  student: studentNavigation,
}

export interface StatFixture {
  label: string
  value: string | number
  hint?: string
}

export interface AssignmentSummary {
  id: string
  title: string
  className: string
  kind: 'Test' | 'Domácí úkol'
  dueLabel: string
  dueDate: string
  submitted: number
  total: number
  closed?: boolean
  to?: string
}

export type SubmissionStatus = 'review' | 'approved' | 'processing' | 'published' | 'missing'

export interface SubmissionSummary {
  id: string
  studentName: string
  initials: string
  assignmentTitle: string
  className: string
  points: number | null
  maxPoints: number
  status: SubmissionStatus
  statusLabel: string
  tone: ChipTone
  submittedAt: string | null
  timeLabel?: string
  to?: string
}

export interface UncertaintyFixture {
  title: string
  description: string
}

export interface ReviewFixture extends SubmissionSummary {
  fileName: string
  evaluatedAt: string
  model: string
  feedback: string
  mobileFeedback: string
  uncertainties: UncertaintyFixture[]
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

export interface ClassStudent {
  id: string
  name: string
  initials: string
  submitted: number
  total: number
  average: number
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
