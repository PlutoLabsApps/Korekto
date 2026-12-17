<script setup lang="ts">
import type { SubmissionSummary } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'

const props = defineProps<{
  submissions: SubmissionSummary[]
}>()

const { t } = useI18n()

const reviewPath = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'

function openReview(event: MouseEvent, submission: SubmissionSummary) {
  if (submission.status !== 'review') return
  if (event.target instanceof Element && event.target.closest('a, button')) return
  void navigateTo(submission.to ?? reviewPath)
}

function actionLabel(submission: SubmissionSummary) {
  if (submission.status === 'review') return t('teacher.actionReview')
  if (submission.status === 'approved' || submission.status === 'published')
    return t('teacher.actionView')
  if (submission.status === 'missing') return t('teacher.actionRemind')
  return ''
}
</script>

<template>
  <div class="relative overflow-x-auto rounded-lg border border-border-default bg-surface-primary">
    <table class="w-full min-w-[800px] border-collapse" data-submission-table>
      <caption class="sr-only">
        {{
          t('teacher.submissionsCaption', {
            assignment: props.submissions[0]?.assignmentTitle ?? '',
          })
        }}
      </caption>
      <thead>
        <tr
          class="h-11 border-b border-border-default text-left text-xs font-medium text-text-tertiary"
        >
          <th scope="col" class="px-5 font-medium">{{ t('teacher.columns.student') }}</th>
          <th scope="col" class="w-[120px] px-2 font-medium">
            {{ t('teacher.columns.submitted') }}
          </th>
          <th scope="col" class="w-[150px] px-2 font-medium">{{ t('teacher.columns.status') }}</th>
          <th scope="col" class="w-20 px-2 font-medium">{{ t('teacher.columns.points') }}</th>
          <th scope="col" class="w-[130px] px-5 font-medium">
            <span class="sr-only">{{ t('teacher.columns.actions') }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="submission in submissions"
          :key="submission.id"
          class="h-14 border-b border-border-default last:border-b-0"
          :class="submission.status === 'review' && 'cursor-pointer'"
          data-submission-row
          @click="openReview($event, submission)"
        >
          <th scope="row" class="px-5 text-left font-medium">
            <div class="flex items-center gap-2.5">
              <KAvatar :initials="submission.initials" size="sm" />
              <span class="text-body text-text-primary" data-student-name>
                {{ submission.studentName }}
              </span>
            </div>
          </th>
          <td class="px-2 text-small text-text-secondary" data-submitted-at>
            {{ submission.submittedAt ?? '—' }}
          </td>
          <td class="px-2">
            <KChip :tone="submission.tone" data-status>{{ submission.statusLabel }}</KChip>
          </td>
          <td
            class="px-2 text-text-primary"
            :class="
              submission.points === null
                ? 'text-small text-text-secondary'
                : 'text-body font-medium'
            "
            data-points
          >
            {{
              submission.points === null ? '—' : `${submission.points} / ${submission.maxPoints}`
            }}
          </td>
          <td class="px-5 text-right" data-action>
            <KButton
              v-if="submission.status === 'review'"
              :to="submission.to ?? reviewPath"
              kind="ghost"
              size="sm"
            >
              {{ actionLabel(submission) }}
            </KButton>
            <KButton v-else-if="actionLabel(submission)" kind="ghost" size="sm">
              {{ actionLabel(submission) }}
            </KButton>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
