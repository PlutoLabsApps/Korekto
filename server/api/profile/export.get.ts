import { eq } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import {
  appeals,
  classMembers,
  notificationPreferences,
  notifications,
  submissions,
} from '../../db/schema'
import { requireUser, toPublicUser } from '../../utils/auth'
import { useDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const db = useDb()

  const [memberships, ownSubmissions, ownAppeals, ownNotifications, preferences] =
    await Promise.all([
      db.query.classMembers.findMany({ where: eq(classMembers.studentId, user.id) }),
      db.query.submissions.findMany({
        where: eq(submissions.studentId, user.id),
        with: { submissionFiles: true },
      }),
      db.query.appeals.findMany({ where: eq(appeals.studentId, user.id) }),
      db.query.notifications.findMany({ where: eq(notifications.userId, user.id) }),
      db.query.notificationPreferences.findFirst({
        where: eq(notificationPreferences.userId, user.id),
      }),
    ])

  return {
    exportedAt: new Date().toISOString(),
    profile: toPublicUser(user),
    memberships: memberships.map((member) => ({
      id: member.id,
      classId: member.classId,
      status: member.status,
      joinedAt: member.joinedAt,
      removedAt: member.removedAt,
    })),
    submissions: ownSubmissions.map((submission) => ({
      id: submission.id,
      assignmentId: submission.assignmentId,
      status: submission.status,
      rejectionCode: submission.rejectionCode,
      rejectionReason: submission.rejectionReason,
      approvedAt: submission.approvedAt,
      publishedAt: submission.publishedAt,
      deletedAt: submission.deletedAt,
      createdAt: submission.createdAt,
      files: submission.submissionFiles.map((file) => ({
        id: file.id,
        originalFilename: file.originalFilename,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        sha256: file.sha256,
        pageOrder: file.pageOrder,
        confirmedAt: file.confirmedAt,
        deletedAt: file.deletedAt,
        createdAt: file.createdAt,
      })),
    })),
    appeals: ownAppeals.map((appeal) => ({
      id: appeal.id,
      submissionId: appeal.submissionId,
      status: appeal.status,
      reason: appeal.reason,
      teacherResponse: appeal.teacherResponse,
      resolvedAt: appeal.resolvedAt,
      createdAt: appeal.createdAt,
      updatedAt: appeal.updatedAt,
    })),
    notifications: ownNotifications.map((notification) => ({
      id: notification.id,
      type: notification.type,
      entityType: notification.entityType,
      entityId: notification.entityId,
      payload: notification.payload,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    })),
    notificationPreferences: preferences
      ? {
          emailOnPublish: preferences.emailOnPublish,
          emailOnAppeal: preferences.emailOnAppeal,
          inAppEnabled: preferences.inAppEnabled,
          updatedAt: preferences.updatedAt,
        }
      : null,
  }
})
