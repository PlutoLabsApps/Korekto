import { and, eq, inArray, or } from 'drizzle-orm'
import { classMembers, classes, classTeachers } from '../db/schema'
import type { AuthUser } from './auth'
import { useDb } from './db'

export function canAccessPrivateProfileFields(
  requester: Pick<AuthUser, 'id' | 'role'>,
  targetId: string,
  isClassTeacherOfTarget: boolean,
): boolean {
  if (requester.id === targetId) {
    return true
  }
  return requester.role === 'teacher' && isClassTeacherOfTarget
}

export async function hasPrivateProfileAccess(
  requester: AuthUser,
  targetId: string,
): Promise<boolean> {
  if (requester.id === targetId) {
    return true
  }
  if (requester.role !== 'teacher') {
    return false
  }
  const db = useDb()
  const memberships = await db.query.classTeachers.findMany({
    where: eq(classTeachers.teacherId, requester.id),
  })
  const teacherFilter =
    memberships.length > 0
      ? or(
          eq(classes.teacherId, requester.id),
          inArray(
            classes.id,
            memberships.map((membership) => membership.classId),
          ),
        )
      : eq(classes.teacherId, requester.id)
  const rows = await db
    .select({ id: classMembers.id })
    .from(classMembers)
    .innerJoin(classes, eq(classes.id, classMembers.classId))
    .where(
      and(eq(classMembers.studentId, targetId), teacherFilter, eq(classMembers.status, 'active')),
    )
  return canAccessPrivateProfileFields(requester, targetId, rows.length > 0)
}
