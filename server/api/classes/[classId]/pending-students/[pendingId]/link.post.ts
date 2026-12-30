import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { linkPendingStudentSchema } from '../../../../../../shared/utils/classes'
import { classMembers, classes, pendingStudents, users } from '../../../../../db/schema'
import { requireRole } from '../../../../../utils/auth'
import { isClassTeacher, isUuid, toClassMember } from '../../../../../utils/classes'
import { isUniqueViolation, useDb } from '../../../../../utils/db'
import { useLogger } from '../../../../../utils/logger'
import { readValidatedJson } from '../../../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  const pendingId = getRouterParam(event, 'pendingId')
  if (!isUuid(classId) || !isUuid(pendingId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, linkPendingStudentSchema)
  const db = useDb()

  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow || !(await isClassTeacher(classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (classRow.archivedAt !== null) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const pending = await db.query.pendingStudents.findFirst({
    where: and(eq(pendingStudents.id, pendingId), eq(pendingStudents.classId, classId)),
  })
  if (!pending) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (pending.status !== 'pending') {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const target = await db.query.users.findFirst({
    columns: { passwordHash: false },
    where: eq(users.id, input.studentId),
  })
  if (!target) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (target.role !== 'student') {
    throw createError({ statusCode: 403, message: 'errors.forbidden' })
  }

  const existingMember = await db.query.classMembers.findFirst({
    where: and(
      eq(classMembers.classId, classId),
      eq(classMembers.studentId, input.studentId),
      eq(classMembers.status, 'active'),
    ),
  })
  if (existingMember) {
    // The student already joined: link the pending record to that membership
    // instead of creating a duplicate one.
    const [linked] = await db
      .update(pendingStudents)
      .set({
        status: 'linked',
        linkedStudentId: input.studentId,
        linkedMemberId: existingMember.id,
        linkedById: user.id,
        linkedAt: new Date(),
      })
      .where(and(eq(pendingStudents.id, pendingId), eq(pendingStudents.status, 'pending')))
      .returning()
    if (!linked) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    useLogger('classes').info('Pending student linked', {
      classId,
      pendingStudentId: pendingId,
      memberId: existingMember.id,
      studentId: input.studentId,
      teacherId: user.id,
    })
    return {
      member: toClassMember(existingMember, target),
      pendingStudent: {
        id: linked.id,
        classId: linked.classId,
        name: linked.name,
        status: linked.status,
        linkedStudentId: linked.linkedStudentId,
        linkedMemberId: linked.linkedMemberId,
        linkedAt: linked.linkedAt,
        removedAt: linked.removedAt,
        createdAt: linked.createdAt,
      },
    }
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(classMembers)
        .values({ classId, studentId: input.studentId })
        .returning()
      if (!created) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      const [linked] = await tx
        .update(pendingStudents)
        .set({
          status: 'linked',
          linkedStudentId: input.studentId,
          linkedMemberId: created.id,
          linkedById: user.id,
          linkedAt: new Date(),
        })
        .where(and(eq(pendingStudents.id, pendingId), eq(pendingStudents.status, 'pending')))
        .returning()
      if (!linked) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }
      return { member: created, pending: linked }
    })

    useLogger('classes').info('Pending student linked', {
      classId,
      pendingStudentId: pendingId,
      memberId: result.member.id,
      studentId: input.studentId,
      teacherId: user.id,
    })

    return {
      member: toClassMember(result.member, target),
      pendingStudent: {
        id: result.pending.id,
        classId: result.pending.classId,
        name: result.pending.name,
        status: result.pending.status,
        linkedStudentId: result.pending.linkedStudentId,
        linkedMemberId: result.pending.linkedMemberId,
        linkedAt: result.pending.linkedAt,
        removedAt: result.pending.removedAt,
        createdAt: result.pending.createdAt,
      },
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }
})
