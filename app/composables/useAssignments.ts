import type { AssignmentSummary, ChipTone } from '~/types/korekto'

export interface AssignmentCriterionDto {
  id: string
  name: string
  description: string
  maxPoints: number
  position: number
}

export interface AssignmentDto {
  id: string
  classId: string
  className: string
  title: string
  description: string
  gradingNotes?: string
  dueAt: string | null
  maxPoints: number
  criteria: AssignmentCriterionDto[]
  submittedCount: number
  createdAt: string
  updatedAt: string
}

export interface ClassDto {
  id: string
  name: string
  subject: string
  schoolYear: string | null
  studentCount: number
  archivedAt: string | null
}

export interface TeacherAssignmentEntry {
  classItem: ClassDto
  assignment: AssignmentDto
}

export interface CriteriaRow {
  id: string
  name: string
  description: string
  maxPoints: string
}

export function assignmentIsClosed(dueAt: string | null, now: number = Date.now()): boolean {
  return dueAt !== null && new Date(dueAt).getTime() < now
}

export function formatPoints(value: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'cs' ? 'cs-CZ' : 'en-US', {
    maximumFractionDigits: 2,
  }).format(value)
}

// The contract has no cross-class assignment list (§4), so the dashboard lists
// every owned class and fans out to its assignments in parallel.
export async function loadTeacherAssignments(): Promise<TeacherAssignmentEntry[]> {
  // Hard loads run this through useAsyncData on the server; without the session
  // cookie the fan-out 401s and the dashboard sections render their error states.
  const requestHeaders = import.meta.server ? { headers: useRequestHeaders(['cookie']) } : {}
  const { classes } = await $fetch<{ classes: ClassDto[] }>('/api/classes', requestHeaders)
  const perClass = await Promise.all(
    classes.map(async (classItem) => {
      const { assignments } = await $fetch<{ assignments: AssignmentDto[] }>(
        `/api/classes/${classItem.id}/assignments`,
        requestHeaders,
      )
      return assignments.map((assignment) => ({ classItem, assignment }))
    }),
  )
  return perClass
    .flat()
    .sort(
      (a, b) =>
        new Date(b.assignment.createdAt).getTime() - new Date(a.assignment.createdAt).getTime(),
    )
}

export function useAssignmentPresentation() {
  const { locale, t } = useI18n()
  const dateLocale = computed(() => (locale.value === 'cs' ? 'cs-CZ' : 'en-US'))

  function formatPointsForLocale(value: number): string {
    return formatPoints(value, dateLocale.value)
  }

  function formatDueDate(dueAt: string | null): string | null {
    if (!dueAt) return null
    return new Intl.DateTimeFormat(dateLocale.value, {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).format(new Date(dueAt))
  }

  function formatDueShort(dueAt: string | null): string {
    if (!dueAt) return ''
    return new Intl.DateTimeFormat(dateLocale.value, {
      day: 'numeric',
      month: 'numeric',
    }).format(new Date(dueAt))
  }

  function dueLabel(dueAt: string | null): string {
    if (!dueAt) return t('assignments.dueOpen')
    return assignmentIsClosed(dueAt)
      ? t('assignments.dueClosed')
      : t('assignments.dueIn', { date: formatDueShort(dueAt) })
  }

  function statusChip(dueAt: string | null): { label: string; tone: ChipTone } {
    return assignmentIsClosed(dueAt)
      ? { label: t('assignments.statusClosed'), tone: 'default' }
      : { label: t('assignments.statusActive'), tone: 'warning' }
  }

  function toAssignmentCard(entry: TeacherAssignmentEntry): AssignmentSummary {
    const { classItem, assignment } = entry
    return {
      id: assignment.id,
      title: assignment.title,
      className: classItem.name,
      dueLabel: dueLabel(assignment.dueAt),
      dueDate: formatDueDate(assignment.dueAt) ?? '',
      submitted: assignment.submittedCount,
      total: classItem.studentCount,
      closed: assignmentIsClosed(assignment.dueAt),
      to: `/teacher/assignments/${assignment.id}`,
    }
  }

  return {
    formatPointsForLocale,
    formatDueDate,
    formatDueShort,
    dueLabel,
    statusChip,
    toAssignmentCard,
  }
}
