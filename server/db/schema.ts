import { sql } from 'drizzle-orm'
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
  AI_ERROR_CODE_MAX_LENGTH,
  AI_MODEL_NAME_MAX_LENGTH,
  AI_PROVIDER_NAME_MAX_LENGTH,
} from '../../shared/utils/ai'
import { AVATAR_OBJECT_KEY_MAX_LENGTH } from '../../shared/utils/profile'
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
export const pendingStudentStatus = pgEnum('pending_student_status', [
  'pending',
  'linked',
  'removed',
])

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: varchar({ length: EMAIL_MAX_LENGTH }).notNull().unique(),
  passwordHash: text().notNull(),
  name: varchar({ length: NAME_MAX_LENGTH }).notNull(),
  role: userRole().notNull(),
  avatarObjectKey: varchar({ length: AVATAR_OBJECT_KEY_MAX_LENGTH }),
  contactInfo: text(),
  bio: text(),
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

export const classTeachers = pgTable(
  'class_teachers',
  {
    id: uuid().primaryKey().defaultRandom(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    teacherId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    joinedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('class_teachers_class_id_teacher_id_idx').on(table.classId, table.teacherId),
    index('class_teachers_teacher_id_idx').on(table.teacherId),
  ],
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

export const pendingStudents = pgTable(
  'pending_students',
  {
    id: uuid().primaryKey().defaultRandom(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    name: varchar({ length: NAME_MAX_LENGTH }).notNull(),
    status: pendingStudentStatus().notNull().default('pending'),
    // Set only when a teacher links the pending record to a real student account.
    linkedStudentId: uuid().references(() => users.id, { onDelete: 'set null' }),
    linkedMemberId: uuid().references(() => classMembers.id, { onDelete: 'set null' }),
    linkedById: uuid().references(() => users.id, { onDelete: 'set null' }),
    linkedAt: timestamp({ withTimezone: true }),
    removedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('pending_students_class_id_name_pending_idx')
      .on(table.classId, sql`lower(${table.name})`)
      .where(sql`${table.status} = 'pending'`),
    index('pending_students_class_id_status_idx').on(table.classId, table.status),
  ],
)

export type Class = typeof classes.$inferSelect
export type ClassTeacher = typeof classTeachers.$inferSelect
export type ClassMember = typeof classMembers.$inferSelect
export type PendingStudent = typeof pendingStudents.$inferSelect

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

export const aiGradingRunStatus = pgEnum('ai_grading_run_status', ['succeeded', 'failed'])

// grading_job_id (data model §3.5) arrives with the grading_jobs queue in T42;
// migration 0007 omits it until then, and estimated_cost_cents stays 0 until T42
// computes costs. raw_payload keeps a size-capped debug copy of the provider
// output on every run (#23); text fields are bounded in aiGradingResultSchema.
export const aiGradingRuns = pgTable(
  'ai_grading_runs',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    provider: varchar({ length: AI_PROVIDER_NAME_MAX_LENGTH }).notNull(),
    model: varchar({ length: AI_MODEL_NAME_MAX_LENGTH }).notNull(),
    status: aiGradingRunStatus().notNull(),
    recognizedText: text().notNull().default(''),
    overallFeedback: text().notNull().default(''),
    promptTokens: integer().notNull().default(0),
    completionTokens: integer().notNull().default(0),
    estimatedCostCents: integer().notNull().default(0),
    rawPayload: text().notNull().default(''),
    latencyMs: integer(),
    errorCode: varchar({ length: AI_ERROR_CODE_MAX_LENGTH }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ai_grading_runs_submission_id_version_idx').on(table.submissionId, table.version),
    index('ai_grading_runs_created_at_idx').on(table.createdAt),
  ],
)

export const appealStatus = pgEnum('appeal_status', [
  'open',
  'under_review',
  'accepted',
  'dismissed',
])

export const publishedEvaluations = pgTable(
  'published_evaluations',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    publicationVersion: integer().notNull(),
    recognizedText: text().notNull().default(''),
    overallFeedback: text().notNull().default(''),
    totalPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    maxPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull().default(0),
    sourceEvaluationId: uuid().references(() => submissionEvaluations.id, {
      onDelete: 'restrict',
    }),
    publishedById: uuid().references(() => users.id, { onDelete: 'set null' }),
    publishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('published_evaluations_submission_id_publication_version_idx').on(
      table.submissionId,
      table.publicationVersion,
    ),
    index('published_evaluations_submission_id_published_at_idx').on(
      table.submissionId,
      table.publishedAt,
    ),
  ],
)

export const publishedCriterionEvaluations = pgTable(
  'published_criterion_evaluations',
  {
    id: uuid().primaryKey().defaultRandom(),
    publishedEvaluationId: uuid()
      .notNull()
      .references(() => publishedEvaluations.id, { onDelete: 'cascade' }),
    criterionId: uuid()
      .notNull()
      .references(() => assignmentCriteria.id, { onDelete: 'restrict' }),
    name: text().notNull().default(''),
    maxPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull().default(0),
    points: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    feedback: text().notNull().default(''),
  },
  (table) => [
    uniqueIndex('published_criterion_evaluations_published_evaluation_id_criterion_id_idx').on(
      table.publishedEvaluationId,
      table.criterionId,
    ),
  ],
)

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
    uniqueIndex('appeals_submission_id_idx').on(table.submissionId),
    index('appeals_student_id_status_idx').on(table.studentId, table.status),
    index('appeals_created_at_idx').on(table.createdAt),
  ],
)

export const aiCriterionSuggestions = pgTable(
  'ai_criterion_suggestions',
  {
    id: uuid().primaryKey().defaultRandom(),
    runId: uuid()
      .notNull()
      .references(() => aiGradingRuns.id, { onDelete: 'cascade' }),
    criterionId: uuid()
      .notNull()
      .references(() => assignmentCriteria.id, { onDelete: 'restrict' }),
    suggestedPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    feedback: text().notNull().default(''),
    uncertain: boolean().notNull().default(false),
    uncertaintyReason: text(),
  },
  (table) => [
    uniqueIndex('ai_criterion_suggestions_run_id_criterion_id_idx').on(
      table.runId,
      table.criterionId,
    ),
  ],
)

export const submissionEvaluations = pgTable(
  'submission_evaluations',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .unique('submission_evaluations_submission_id_unique')
      .references(() => submissions.id, { onDelete: 'cascade' }),
    sourceAiRunId: uuid().references(() => aiGradingRuns.id, { onDelete: 'set null' }),
    recognizedText: text().notNull().default(''),
    overallFeedback: text().notNull().default(''),
    totalPoints: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull().default(0),
    reviewedById: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('submission_evaluations_submission_id_idx').on(table.submissionId)],
)

export const submissionCriterionEvaluations = pgTable(
  'submission_criterion_evaluations',
  {
    id: uuid().primaryKey().defaultRandom(),
    evaluationId: uuid()
      .notNull()
      .references(() => submissionEvaluations.id, { onDelete: 'cascade' }),
    criterionId: uuid()
      .notNull()
      .references(() => assignmentCriteria.id, { onDelete: 'restrict' }),
    points: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    feedback: text().notNull().default(''),
    uncertainResolved: boolean().notNull().default(true),
  },
  (table) => [
    uniqueIndex('submission_criterion_evaluations_evaluation_id_criterion_id_idx').on(
      table.evaluationId,
      table.criterionId,
    ),
  ],
)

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

export type AiGradingRun = typeof aiGradingRuns.$inferSelect
export type AiCriterionSuggestion = typeof aiCriterionSuggestions.$inferSelect
export type SubmissionEvaluation = typeof submissionEvaluations.$inferSelect
export type SubmissionCriterionEvaluation = typeof submissionCriterionEvaluations.$inferSelect
export type EvaluationHistory = typeof evaluationHistory.$inferSelect

export const aiStudentIdentificationDecision = pgEnum('ai_student_identification_decision', [
  'auto_assigned',
  'needs_confirmation',
  'pending_created',
  'pending_reused',
  'no_name_found',
  'teacher_confirmed',
  'teacher_corrected',
])

// Audit trail for every student-identification attempt (#100): auto-assigns,
// teacher confirmations and corrections included. Never a source for grading.
export const aiStudentIdentifications = pgTable(
  'ai_student_identifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    extractedName: varchar({ length: NAME_MAX_LENGTH }),
    normalizedName: varchar({ length: NAME_MAX_LENGTH }),
    matchedStudentId: uuid().references(() => users.id, { onDelete: 'set null' }),
    pendingStudentId: uuid().references(() => pendingStudents.id, { onDelete: 'set null' }),
    previousStudentId: uuid().references(() => users.id, { onDelete: 'set null' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    decision: aiStudentIdentificationDecision().notNull(),
    confidence: numeric({ precision: 5, scale: 2, mode: 'number' }),
    source: varchar({ length: 32 }),
    provider: varchar({ length: AI_PROVIDER_NAME_MAX_LENGTH }),
    model: varchar({ length: AI_MODEL_NAME_MAX_LENGTH }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_student_identifications_submission_id_idx').on(table.submissionId),
    index('ai_student_identifications_class_id_idx').on(table.classId),
  ],
)

export type AiStudentIdentification = typeof aiStudentIdentifications.$inferSelect

export type PublishedEvaluation = typeof publishedEvaluations.$inferSelect
export type PublishedCriterionEvaluation = typeof publishedCriterionEvaluations.$inferSelect
export type Appeal = typeof appeals.$inferSelect

export const visualReviewRunSource = pgEnum('visual_review_run_source', ['ci', 'manual', 'import'])

export const visualReviewDecision = pgEnum('visual_review_decision', [
  'approved',
  'rejected',
  'needs_changes',
])

export const visualReviewRuns = pgTable(
  'visual_review_runs',
  {
    id: uuid().primaryKey().defaultRandom(),
    label: varchar({ length: 200 }).notNull(),
    commitSha: varchar({ length: 64 }),
    source: visualReviewRunSource().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('visual_review_runs_created_at_idx').on(table.createdAt)],
)

export type VisualReviewRun = typeof visualReviewRuns.$inferSelect

export const visualReviewScreenshots = pgTable(
  'visual_review_screenshots',
  {
    id: uuid().primaryKey().defaultRandom(),
    runId: uuid()
      .notNull()
      .references(() => visualReviewRuns.id, { onDelete: 'cascade' }),
    testId: varchar({ length: 200 }).notNull(),
    objectKey: varchar({ length: 1024 }).notNull(),
    sha256: varchar({ length: 64 }),
    sizeBytes: integer(),
    width: integer(),
    height: integer(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('visual_review_screenshots_run_id_test_id_idx').on(table.runId, table.testId),
    index('visual_review_screenshots_test_id_idx').on(table.testId),
  ],
)

export type VisualReviewScreenshot = typeof visualReviewScreenshots.$inferSelect

export const visualReviewApprovals = pgTable(
  'visual_review_approvals',
  {
    id: uuid().primaryKey().defaultRandom(),
    screenshotId: uuid().references(() => visualReviewScreenshots.id, {
      onDelete: 'set null',
    }),
    runId: uuid().references(() => visualReviewRuns.id, { onDelete: 'set null' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    decision: visualReviewDecision().notNull(),
    reason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('visual_review_approvals_screenshot_id_created_at_idx').on(
      table.screenshotId,
      table.createdAt,
    ),
  ],
)

export type VisualReviewApproval = typeof visualReviewApprovals.$inferSelect

export const visualReviewComparisons = pgTable(
  'visual_review_comparisons',
  {
    id: uuid().primaryKey().defaultRandom(),
    baselineScreenshotId: uuid()
      .notNull()
      .references(() => visualReviewScreenshots.id, { onDelete: 'cascade' }),
    candidateScreenshotId: uuid()
      .notNull()
      .references(() => visualReviewScreenshots.id, { onDelete: 'cascade' }),
    differingPixels: integer().notNull(),
    diffRatio: numeric({ precision: 8, scale: 6, mode: 'number' }).notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('visual_review_comparisons_baseline_candidate_idx').on(
      table.baselineScreenshotId,
      table.candidateScreenshotId,
    ),
  ],
)

export type VisualReviewComparison = typeof visualReviewComparisons.$inferSelect

export const notificationChannel = pgEnum('notification_channel', ['in_app', 'email'])
export const deliveryStatus = pgEnum('delivery_status', ['pending', 'running', 'sent', 'failed'])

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
    dedupeKey: varchar({ length: 160 }).notNull().unique(),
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
    uniqueIndex('notification_deliveries_notification_id_channel_idx').on(
      table.notificationId,
      table.channel,
    ),
    index('notification_deliveries_status_next_run_at_idx').on(table.status, table.nextRunAt),
  ],
)

export type NotificationDelivery = typeof notificationDeliveries.$inferSelect
