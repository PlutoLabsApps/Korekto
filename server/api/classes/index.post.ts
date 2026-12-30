import { createError, defineEventHandler, setResponseStatus } from 'h3'
import { createClassSchema } from '../../../shared/utils/classes'
import { classes, classTeachers } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { toClassDetail } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { generateJoinCode } from '../../utils/join-code'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, createClassSchema)

  const db = useDb()
  const classRow = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(classes)
      .values({
        teacherId: user.id,
        name: input.name,
        subject: input.subject,
        schoolYear: input.schoolYear || null,
        joinCode: await generateJoinCode(),
      })
      .returning()
    if (!created) {
      throw createError({ statusCode: 500, message: 'errors.unexpected' })
    }
    await tx.insert(classTeachers).values({ classId: created.id, teacherId: user.id })
    return created
  })

  useLogger('classes').info('Class created', { classId: classRow.id, teacherId: user.id })
  setResponseStatus(event, 201)
  return {
    class: {
      ...toClassDetail(classRow),
      teachers: [
        {
          id: user.id,
          name: user.name,
          email: user.email,
          joinedAt: classRow.createdAt,
          isOwner: true,
        },
      ],
    },
  }
})
