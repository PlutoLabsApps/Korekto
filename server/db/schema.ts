import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'
import {
  ASSIGNMENT_TITLE_MAX_LENGTH,
  CRITERION_NAME_MAX_LENGTH,
} from '../../shared/utils/assignments'
import { EMAIL_MAX_LENGTH, NAME_MAX_LENGTH, USER_ROLES } from '../../shared/utils/auth'
import {
  CLASS_NAME_MAX_LENGTH,
  SCHOOL_YEAR_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
} from '../../shared/utils/classes'

export const userRole = pgEnum('user_role', USER_ROLES)
export const classMemberStatus = pgEnum('class_member_status', ['active', 'removed'])

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: varchar({ length: EMAIL_MAX_LENGTH }).notNull().unique(),
  passwordHash: text().notNull(),
  name: varchar({ length: NAME_MAX_LENGTH }).notNull(),
  role: userRole().notNull(),
  sessionVersion: integer().notNull().default(1),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export type User = typeof users.$inferSelect

export const classes = pgTable(
  'classes',
  {
    id: uuid().primaryKey().defaultRandom(),
    teacherId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    name: varchar({ length: CLASS_NAME_MAX_LENGTH }).notNull(),
    subject: varchar({ length: SUBJECT_MAX_LENGTH }).notNull(),
    schoolYear: varchar({ length: SCHOOL_YEAR_MAX_LENGTH }),
    joinCode: varchar({ length: 16 }).notNull().unique('classes_join_code_unique'),
    joinCodeEnabled: boolean().notNull().default(true),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('classes_teacher_id_archived_at_idx').on(table.teacherId, table.archivedAt)],
)

export const classMembers = pgTable(
  'class_members',
  {
    id: uuid().primaryKey().defaultRandom(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: classMemberStatus().notNull().default('active'),
    joinedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    uniqueIndex('class_members_class_id_student_id_active_idx')
      .on(table.classId, table.studentId)
      .where(sql`${table.status} = 'active'`),
    index('class_members_student_id_status_idx').on(table.studentId, table.status),
  ],
)

export type Class = typeof classes.$inferSelect
export type ClassMember = typeof classMembers.$inferSelect

export const assignments = pgTable(
  'assignments',
  {
    id: uuid().primaryKey().defaultRandom(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    createdById: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    title: varchar({ length: ASSIGNMENT_TITLE_MAX_LENGTH }).notNull(),
    description: text().notNull().default(''),
    gradingNotes: text().notNull().default(''),
    dueAt: timestamp({ withTimezone: true }),
    maxPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('assignments_class_id_created_at_idx').on(table.classId, table.createdAt),
    check('assignments_max_points_positive', sql`${table.maxPoints} > 0`),
  ],
)

export const assignmentCriteria = pgTable(
  'assignment_criteria',
  {
    id: uuid().primaryKey().defaultRandom(),
    assignmentId: uuid()
      .notNull()
      .references(() => assignments.id, { onDelete: 'cascade' }),
    name: varchar({ length: CRITERION_NAME_MAX_LENGTH }).notNull(),
    description: text().notNull().default(''),
    maxPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('assignment_criteria_assignment_id_position_idx').on(
      table.assignmentId,
      table.position,
    ),
    check('assignment_criteria_max_points_non_negative', sql`${table.maxPoints} >= 0`),
  ],
)

export type Assignment = typeof assignments.$inferSelect
export type AssignmentCriterion = typeof assignmentCriteria.$inferSelect
