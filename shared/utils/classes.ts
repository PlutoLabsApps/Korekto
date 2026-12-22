import { NAME_MAX_LENGTH } from './auth'
import { z } from 'zod'

export const CLASS_NAME_MAX_LENGTH = 100
export const SUBJECT_MAX_LENGTH = 100
export const SCHOOL_YEAR_MAX_LENGTH = 20
export const JOIN_CODE_LENGTH = 8

export const CLASS_MESSAGE_PARAMS = {
  classNameMax: CLASS_NAME_MAX_LENGTH,
  subjectMax: SUBJECT_MAX_LENGTH,
  schoolYearMax: SCHOOL_YEAR_MAX_LENGTH,
  joinCodeLength: JOIN_CODE_LENGTH,
}

const classNameSchema = z
  .string('validation.classNameRequired')
  .trim()
  .min(1, 'validation.classNameRequired')
  .max(CLASS_NAME_MAX_LENGTH, 'validation.classNameMax')

const subjectSchema = z
  .string('validation.subjectRequired')
  .trim()
  .min(1, 'validation.subjectRequired')
  .max(SUBJECT_MAX_LENGTH, 'validation.subjectMax')

const schoolYearSchema = z
  .string('validation.schoolYearInvalid')
  .trim()
  .min(1, 'validation.schoolYearInvalid')
  .max(SCHOOL_YEAR_MAX_LENGTH, 'validation.schoolYearMax')

export const createClassSchema = z.object({
  name: classNameSchema,
  subject: subjectSchema,
  schoolYear: schoolYearSchema.optional(),
})

export const updateClassSchema = z.object({
  name: classNameSchema.optional(),
  subject: subjectSchema.optional(),
  schoolYear: schoolYearSchema.nullable().optional(),
  joinCodeEnabled: z.boolean('validation.joinCodeEnabledInvalid').optional(),
})

export const joinClassSchema = z.object({
  joinCode: z
    .string('validation.joinCodeRequired')
    .trim()
    .length(JOIN_CODE_LENGTH, 'validation.joinCodeLength')
    .transform((code) => code.toUpperCase()),
})

export const createPendingStudentSchema = z.object({
  name: z
    .string('validation.nameRequired')
    .trim()
    .min(1, 'validation.nameRequired')
    .max(NAME_MAX_LENGTH, 'validation.nameMax'),
})

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const linkPendingStudentSchema = z.object({
  studentId: z.string().refine((value) => UUID_PATTERN.test(value), {
    message: 'validation.studentIdInvalid',
  }),
  confirm: z.literal(true, { message: 'validation.linkConfirmationRequired' }),
})

export type CreateClassInput = z.infer<typeof createClassSchema>
export type UpdateClassInput = z.infer<typeof updateClassSchema>
export type JoinClassInput = z.infer<typeof joinClassSchema>
export type CreatePendingStudentInput = z.infer<typeof createPendingStudentSchema>
export type LinkPendingStudentInput = z.infer<typeof linkPendingStudentSchema>
