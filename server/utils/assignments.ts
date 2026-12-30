import { and, asc, eq, inArray } from 'drizzle-orm'
import {
  assignmentCriteria,
  assignments,
  classMembers,
  classes,
  type Assignment,
  type AssignmentCriterion,
  type Class,
} from '../db/schema'
import type { AuthUser } from './auth'
import { isClassTeacher } from './classes'
import { useDb } from './db'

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
  dueAt: Date | null
  maxPoints: number
  criteria: AssignmentCriterionDto[]
  submittedCount: number
  createdAt: Date
  updatedAt: Date
}

export function toAssignmentCriterionDto(criterion: AssignmentCriterion): AssignmentCriterionDto {
  return {
    id: criterion.id,
    name: criterion.name,
    description: criterion.description,
    maxPoints: criterion.maxPoints,
    position: criterion.position,
  }
}

export interface AssignmentDtoOptions {
  className: string
  criteria: AssignmentCriterion[]
  includeGradingNotes: boolean
  // Submissions arrive with T13; the count stays 0 until then (contract §4).
  submittedCount?: number
}

export function toAssignmentDto(
  assignment: Assignment,
  options: AssignmentDtoOptions,
): AssignmentDto {
  return {
    id: assignment.id,
    classId: assignment.classId,
    className: options.className,
    title: assignment.title,
    description: assignment.description,
    ...(options.includeGradingNotes ? { gradingNotes: assignment.gradingNotes } : {}),
    dueAt: assignment.dueAt,
    maxPoints: assignment.maxPoints,
    criteria: options.criteria.map(toAssignmentCriterionDto),
    submittedCount: options.submittedCount ?? 0,
    createdAt: assignment.createdAt,
    updatedAt: assignment.updatedAt,
  }
}

export interface AssignmentWithClass {
  assignment: Assignment
  classRow: Class
}

export async function loadAssignmentWithClass(
  assignmentId: string,
): Promise<AssignmentWithClass | null> {
  const db = useDb()
  const assignment = await db.query.assignments.findFirst({
    where: eq(assignments.id, assignmentId),
  })
  if (!assignment) return null

  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, assignment.classId),
  })
  if (!classRow) return null
  return { assignment, classRow }
}

export async function loadAssignmentCriteria(
  assignmentIds: string[],
): Promise<Map<string, AssignmentCriterion[]>> {
  if (assignmentIds.length === 0) return new Map()

  const rows = await useDb().query.assignmentCriteria.findMany({
    where: inArray(assignmentCriteria.assignmentId, assignmentIds),
    orderBy: [asc(assignmentCriteria.position)],
  })

  const grouped = new Map<string, AssignmentCriterion[]>()
  for (const row of rows) {
    const list = grouped.get(row.assignmentId)
    if (list) list.push(row)
    else grouped.set(row.assignmentId, [row])
  }
  return grouped
}

export async function isActiveMember(classId: string, studentId: string): Promise<boolean> {
  const membership = await useDb().query.classMembers.findFirst({
    where: and(
      eq(classMembers.classId, classId),
      eq(classMembers.studentId, studentId),
      eq(classMembers.status, 'active'),
    ),
  })
  return membership?.status === 'active'
}

export type ResourceAccess = 'owner' | 'member'

export async function resolveClassAccess(
  user: AuthUser,
  classRow: Class,
): Promise<ResourceAccess | null> {
  if (user.role === 'teacher' && (await isClassTeacher(classRow, user.id))) return 'owner'
  if (user.role === 'student' && (await isActiveMember(classRow.id, user.id))) return 'member'
  return null
}

// An assignment is available to its class teachers and active student members;
// anyone else gets a 404 so the resource stays hidden.
export async function resolveAssignmentAccess(
  user: AuthUser,
  context: AssignmentWithClass,
): Promise<ResourceAccess | null> {
  if (user.role === 'teacher' && (await isClassTeacher(context.classRow, user.id))) return 'owner'
  if (user.role === 'student' && (await isActiveMember(context.classRow.id, user.id)))
    return 'member'
  return null
}
