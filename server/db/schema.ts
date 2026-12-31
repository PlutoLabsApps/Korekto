import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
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
import {
  APPEAL_STATUSES,
  SUBMISSION_REJECTION_CODES,
  SUBMISSION_STATUSES,
} from '../../shared/utils/submission-states'
import {
  OCR_ENGINE_MAX_LENGTH,
  SUBMISSION_FILE_NAME_MAX_LENGTH,
  SUBMISSION_MIME_TYPE_MAX_LENGTH,
  SUBMISSION_OBJECT_KEY_MAX_LENGTH,
  SUBMISSION_SHA256_LENGTH,
} from '../../shared/utils/submissions'

export const userRole = pgEnum('user_role', USER_ROLES)
export const classMemberStatus = pgEnum('class_member_status', ['active', 'removed'])

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: varchar({ length: EMAIL_MAX_LENGTH }).notNull().unique(),
  passwordHash: text().notNull(),
  name: varchar({ length: NAME_MAX_LENGTH }).notNull(),
  role: userRole().notNull(),
  sessionVersion: integer().notNull().default(1),
  deletedAt: timestamp({ withTimezone: true }),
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

export const submissionStatus = pgEnum('submission_status', SUBMISSION_STATUSES)
export const submissionRejectionCode = pgEnum(
  'submission_rejection_code',
  SUBMISSION_REJECTION_CODES,
)

export const submissions = pgTable(
  'submissions',
  {
    id: uuid().primaryKey().defaultRandom(),
    assignmentId: uuid()
      .notNull()
      .references(() => assignments.id, { onDelete: 'cascade' }),
    studentId: uuid().references(() => users.id, { onDelete: 'set null' }),
    uploadedById: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: submissionStatus().notNull().default('uploaded'),
    rejectionCode: submissionRejectionCode(),
    rejectionReason: text(),
    approvedById: uuid().references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp({ withTimezone: true }),
    publishedById: uuid().references(() => users.id, { onDelete: 'set null' }),
    publishedAt: timestamp({ withTimezone: true }),
    publicationVersion: integer().notNull().default(0),
    retentionExpiresAt: timestamp({ withTimezone: true }),
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('submissions_assignment_id_status_idx').on(table.assignmentId, table.status),
    index('submissions_student_id_status_idx').on(table.studentId, table.status),
    index('submissions_retention_expires_at_idx').on(table.retentionExpiresAt),
    // One active submission per student per assignment (data model §3.4).
    uniqueIndex('submissions_assignment_id_student_id_active_idx')
      .on(table.assignmentId, table.studentId)
      .where(sql`${table.studentId} IS NOT NULL AND ${table.deletedAt} IS NULL`),
  ],
)

export const submissionFiles = pgTable(
  'submission_files',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    objectKey: varchar({ length: SUBMISSION_OBJECT_KEY_MAX_LENGTH })
      .notNull()
      .unique('submission_files_object_key_unique'),
    originalFilename: varchar({ length: SUBMISSION_FILE_NAME_MAX_LENGTH }).notNull(),
    mimeType: varchar({ length: SUBMISSION_MIME_TYPE_MAX_LENGTH }).notNull(),
    sizeBytes: integer().notNull(),
    sha256: varchar({ length: SUBMISSION_SHA256_LENGTH }),
    pageOrder: integer().notNull().default(1),
    confirmedAt: timestamp({ withTimezone: true }),
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('submission_files_submission_id_page_order_idx').on(table.submissionId, table.pageOrder),
    check('submission_files_size_bytes_positive', sql`${table.sizeBytes} > 0`),
    check(
      'submission_files_confirmed_requires_sha256',
      sql`${table.confirmedAt} IS NULL OR ${table.sha256} IS NOT NULL`,
    ),
  ],
)

export const submissionsRelations = relations(submissions, ({ many }) => ({
  submissionFiles: many(submissionFiles),
}))

export type Submission = typeof submissions.$inferSelect
export type SubmissionFile = typeof submissionFiles.$inferSelect

// One row per file, replaced on every OCR re-run (#22). The AI provider (#15)
// reads the newest row per submission to fill ai_grading_runs.recognized_text.
export const ocrExtractions = pgTable(
  'ocr_extractions',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    fileId: uuid()
      .notNull()
      .references(() => submissionFiles.id, { onDelete: 'cascade' }),
    objectKey: varchar({ length: SUBMISSION_OBJECT_KEY_MAX_LENGTH })
      .notNull()
      .unique('ocr_extractions_object_key_unique'),
    text: text().notNull(),
    confidence: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
    engine: varchar({ length: OCR_ENGINE_MAX_LENGTH }).notNull(),
    extractedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ocr_extractions_file_id_unique').on(table.fileId),
    index('ocr_extractions_submission_id_idx').on(table.submissionId),
  ],
)

export type OcrExtraction = typeof ocrExtractions.$inferSelect

export const appealStatus = pgEnum('appeal_status', APPEAL_STATUSES)

export const appeals = pgTable(
  'appeals',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: appealStatus().notNull().default('open'),
    reason: text().notNull(),
    teacherResponse: text(),
    resolvedById: uuid().references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('appeals_submission_id_unique').on(table.submissionId),
    index('appeals_student_id_status_idx').on(table.studentId, table.status),
  ],
)

export type Appeal = typeof appeals.$inferSelect

// Append-only audit log (data model §3.6); T32 writes `appeal_resolved` rows.
export const evaluationHistory = pgTable(
  'evaluation_history',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'restrict' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    action: varchar({ length: 64 }).notNull(),
    fromStatus: submissionStatus(),
    toStatus: submissionStatus(),
    changes: jsonb().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('evaluation_history_submission_id_created_at_idx').on(
      table.submissionId,
      table.createdAt,
    ),
  ],
)

export type EvaluationHistory = typeof evaluationHistory.$inferSelect

export const notifications = pgTable(
  'notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar({ length: 64 }).notNull(),
    entityType: varchar({ length: 40 }).notNull(),
    entityId: uuid().notNull(),
    dedupeKey: varchar({ length: 160 }).notNull().unique('notifications_dedupe_key_unique'),
    payload: jsonb().notNull().default({}),
    readAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notifications_user_id_read_at_created_at_idx').on(
      table.userId,
      table.readAt,
      table.createdAt,
    ),
  ],
)

export type Notification = typeof notifications.$inferSelect

export const notificationChannel = pgEnum('notification_channel', ['in_app', 'email'])
export const deliveryStatus = pgEnum('delivery_status', ['pending', 'running', 'sent', 'failed'])

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuid().primaryKey().defaultRandom(),
    notificationId: uuid()
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    channel: notificationChannel().notNull(),
    status: deliveryStatus().notNull().default('pending'),
    attempts: integer().notNull().default(0),
    nextRunAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lockToken: uuid(),
    lockedAt: timestamp({ withTimezone: true }),
    heartbeatAt: timestamp({ withTimezone: true }),
    lastError: text(),
    sentAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notification_deliveries_notification_id_channel_unique').on(
      table.notificationId,
      table.channel,
    ),
    index('notification_deliveries_status_next_run_at_idx').on(table.status, table.nextRunAt),
  ],
)

export type NotificationDelivery = typeof notificationDeliveries.$inferSelect

export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  emailOnPublish: boolean().notNull().default(true),
  emailOnAppeal: boolean().notNull().default(true),
  inAppEnabled: boolean().notNull().default(true),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export type NotificationPreference = typeof notificationPreferences.$inferSelect
