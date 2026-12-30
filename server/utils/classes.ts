import { and, count, eq, inArray } from 'drizzle-orm'
import { classMembers, classTeachers, users, type Class, type ClassMember } from '../db/schema'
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

export async function isClassTeacher(classRow: Class, teacherId: string): Promise<boolean> {
  if (classRow.teacherId === teacherId) return true
  const membership = await useDb().query.classTeachers.findFirst({
    where: and(eq(classTeachers.classId, classRow.id), eq(classTeachers.teacherId, teacherId)),
  })
  return Boolean(membership)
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

export interface ClassTeacherEntry {
  id: string
  name: string
  email: string
  joinedAt: Date
  isOwner: boolean
}

export async function listClassTeachers(classRow: Class): Promise<ClassTeacherEntry[]> {
  const db = useDb()
  const memberships = await db.query.classTeachers.findMany({
    where: eq(classTeachers.classId, classRow.id),
  })
  const teacherIds = [
    ...new Set([classRow.teacherId, ...memberships.map((membership) => membership.teacherId)]),
  ]
  const teacherRows = await db.query.users.findMany({
    columns: { passwordHash: false },
    where: inArray(users.id, teacherIds),
  })
  const membershipsByTeacher = new Map(
    memberships.map((membership) => [membership.teacherId, membership]),
  )

  return teacherRows
    .map((teacher) => ({
      id: teacher.id,
      name: teacher.name,
      email: teacher.email,
      joinedAt: membershipsByTeacher.get(teacher.id)?.joinedAt ?? classRow.createdAt,
      isOwner: teacher.id === classRow.teacherId,
    }))
    .sort(
      (a, b) =>
        Number(b.isOwner) - Number(a.isOwner) || a.joinedAt.getTime() - b.joinedAt.getTime(),
    )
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
