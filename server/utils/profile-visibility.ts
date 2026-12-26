import { and, eq } from 'drizzle-orm'
import { classMembers, classes } from '../db/schema'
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
  const rows = await useDb()
    .select({ id: classMembers.id })
    .from(classMembers)
    .innerJoin(classes, eq(classes.id, classMembers.classId))
    .where(
      and(
        eq(classMembers.studentId, targetId),
        eq(classes.teacherId, requester.id),
        eq(classMembers.status, 'active'),
      ),
    )
  return canAccessPrivateProfileFields(requester, targetId, rows.length > 0)
}
