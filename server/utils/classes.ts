import { and, count, eq, inArray } from 'drizzle-orm'
import { classMembers, type Class, type ClassMember } from '../db/schema'
import type { AuthUser } from './auth'
import { useDb } from './db'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_PATTERN.test(value))
}

export async function activeStudentCounts(classIds: string[]): Promise<Map<string, number>> {
  if (classIds.length === 0) {
    return new Map()
  }

  const rows = await useDb()
    .select({ classId: classMembers.classId, studentCount: count() })
    .from(classMembers)
    .where(and(inArray(classMembers.classId, classIds), eq(classMembers.status, 'active')))
    .groupBy(classMembers.classId)

  return new Map(rows.map((row) => [row.classId, row.studentCount]))
}

export interface ClassDetail {
  id: string
  name: string
  subject: string
  schoolYear: string | null
  joinCode: string
  joinCodeEnabled: boolean
  archivedAt: Date | null
}

export interface ClassSummary {
  id: string
  name: string
  subject: string
  schoolYear: string | null
  archivedAt: Date | null
  studentCount: number
}

export interface ClassMemberEntry {
  id: string
  studentId: string
  name: string
  email: string
  role: AuthUser['role']
  status: ClassMember['status']
  joinedAt: Date
  removedAt: Date | null
}

export function toClassDetail(classRow: Class): ClassDetail {
  return {
    id: classRow.id,
    name: classRow.name,
    subject: classRow.subject,
    schoolYear: classRow.schoolYear,
    joinCode: classRow.joinCode,
    joinCodeEnabled: classRow.joinCodeEnabled,
    archivedAt: classRow.archivedAt,
  }
}

export function toClassSummary(classRow: Class, studentCount: number): ClassSummary {
  return {
    id: classRow.id,
    name: classRow.name,
    subject: classRow.subject,
    schoolYear: classRow.schoolYear,
    archivedAt: classRow.archivedAt,
    studentCount,
  }
}

export function toClassMember(member: ClassMember, student: AuthUser): ClassMemberEntry {
  return {
    id: member.id,
    studentId: member.studentId,
    name: student.name,
    email: student.email,
    role: student.role,
    status: member.status,
    joinedAt: member.joinedAt,
    removedAt: member.removedAt,
  }
}
