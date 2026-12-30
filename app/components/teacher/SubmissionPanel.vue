<script setup lang="ts">
import { CloudUpload, Download, ScanText, UserPlus } from '@lucide/vue'
import type { SubmissionStatus } from '#shared/utils/submission-states'
import type { SubmissionDto, SubmissionFileDto } from '~/types/submissions'
import AppSectionHeader from '../app/AppSectionHeader.vue'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KIconButton from '../ui/KIconButton.vue'
import AssignSubmissionDialog from './AssignSubmissionDialog.vue'
import SubmissionOcrDialog from './SubmissionOcrDialog.vue'
import UploadSubmissionDialog from './UploadSubmissionDialog.vue'

const props = defineProps<{
  assignmentId: string
  classId: string
  submissions: SubmissionDto[]
  nextCursor: string | null
  loading: boolean
}>()

const emit = defineEmits<{
  changed: []
  loadMore: [cursor: string]
}>()

const { t, locale } = useI18n()

const uploadOpen = ref(false)
const assignTarget = ref<SubmissionDto | null>(null)
const ocrTarget = ref<SubmissionDto | null>(null)
const downloadError = ref<string | null>(null)

const statusTones: Record<SubmissionStatus, 'default' | 'success' | 'warning' | 'danger' | 'dark'> =
  {
    uploaded: 'default',
    queued: 'default',
    processing: 'dark',
    failed: 'danger',
    needs_review: 'warning',
    approved: 'success',
    rejected: 'danger',
    published: 'success',
  }

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function downloadFile(submission: SubmissionDto, file: SubmissionFileDto) {
  downloadError.value = null
  try {
    const data = await $fetch<{ url: string }>(
      `/api/submissions/${submission.id}/files/${file.id}/download-url`,
    )
    window.open(data.url, '_blank', 'noopener')
  } catch {
    downloadError.value = t('errors.unexpected')
  }
}

function closeAssignDialog() {
  assignTarget.value = null
}

function hasConfirmedImages(submission: SubmissionDto): boolean {
  return submission.files.some(
    (file) => file.confirmedAt !== null && file.mimeType.startsWith('image/'),
  )
}

function onAssigned() {
  assignTarget.value = null
  emit('changed')
}
</script>

<template>
  <section class="flex flex-col gap-4" data-submissions-panel>
    <AppSectionHeader :title="t('teacher.submissions.title')">
      <KButton data-upload-work @click="uploadOpen = true">
        <template #leading>
          <CloudUpload :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('teacher.submissions.upload') }}
      </KButton>
    </AppSectionHeader>

    <p v-if="downloadError" class="text-tiny text-status-danger" data-download-error>
      {{ downloadError }}
    </p>

    <div
      v-if="props.loading"
      class="rounded-lg border border-border-default bg-surface-primary p-6 text-center text-small text-text-secondary"
      data-submissions-loading
    >
      {{ t('common.loading') }}
    </div>
    <div
      v-else-if="props.submissions.length === 0"
      class="rounded-lg border border-border-default bg-surface-primary p-6 text-center text-small text-text-secondary"
      data-submissions-empty
    >
      {{ t('teacher.submissions.empty') }}
    </div>
    <div
      v-else
      class="relative overflow-x-auto rounded-lg border border-border-default bg-surface-primary"
      data-submissions-list
    >
      <table class="w-full min-w-[760px] border-collapse">
        <thead>
          <tr
            class="h-11 border-b border-border-default text-left text-xs font-medium text-text-tertiary"
          >
            <th scope="col" class="px-5 font-medium">{{ t('teacher.columns.student') }}</th>
            <th scope="col" class="w-[170px] px-2 font-medium">
              {{ t('teacher.columns.submitted') }}
            </th>
            <th scope="col" class="w-[150px] px-2 font-medium">
              {{ t('teacher.columns.status') }}
            </th>
            <th scope="col" class="w-[220px] px-2 font-medium">
              {{ t('teacher.submissions.files') }}
            </th>
            <th scope="col" class="w-20 px-5 font-medium">
              <span class="sr-only">{{ t('teacher.columns.actions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="submission in props.submissions"
            :key="submission.id"
            class="h-14 border-b border-border-default last:border-b-0"
            data-submission-row
          >
            <th scope="row" class="px-5 text-left">
              <span
                class="text-body"
                :class="
                  submission.studentName ? 'font-medium text-text-primary' : 'text-text-secondary'
                "
                data-student-name
              >
                {{ submission.studentName ?? t('teacher.submissions.assignNone') }}
              </span>
            </th>
            <td class="px-2 text-small text-text-secondary" data-submitted-at>
              {{ formatTimestamp(submission.createdAt) }}
            </td>
            <td class="px-2">
              <KChip :tone="statusTones[submission.status]" data-status-chip>
                {{ t(`submissionStatus.${submission.status}`) }}
              </KChip>
            </td>
            <td class="px-2">
              <ul class="flex flex-col gap-1">
                <li
                  v-for="file in submission.files"
                  :key="file.id"
                  class="flex items-center gap-2"
                  data-submission-file
                >
                  <span
                    class="truncate text-small text-text-primary"
                    :title="file.originalFilename"
                  >
                    {{ file.originalFilename }}
                  </span>
                  <KIconButton
                    v-if="file.confirmedAt"
                    :label="t('teacher.submissions.download', { name: file.originalFilename })"
                    size="sm"
                    data-download-file
                    @click="downloadFile(submission, file)"
                  >
                    <Download :size="16" :stroke-width="2" aria-hidden="true" />
                  </KIconButton>
                </li>
              </ul>
            </td>
            <td class="px-5 text-right">
              <div class="flex items-center justify-end gap-1.5">
                <KIconButton
                  v-if="hasConfirmedImages(submission)"
                  :label="t('teacher.submissions.ocr')"
                  size="sm"
                  data-ocr-submission
                  @click="ocrTarget = submission"
                >
                  <ScanText :size="16" :stroke-width="2" aria-hidden="true" />
                </KIconButton>
                <KButton
                  v-if="submission.status === 'uploaded'"
                  kind="ghost"
                  size="sm"
                  data-assign-submission
                  @click="assignTarget = submission"
                >
                  <template #leading>
                    <UserPlus :size="16" :stroke-width="2" aria-hidden="true" />
                  </template>
                  {{
                    t(
                      submission.studentId
                        ? 'teacher.submissions.correctAssign'
                        : 'teacher.submissions.assign',
                    )
                  }}
                </KButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="props.nextCursor" class="flex justify-center">
      <KButton
        kind="secondary"
        data-load-more-submissions
        @click="props.nextCursor && emit('loadMore', props.nextCursor)"
      >
        {{ t('teacher.submissions.loadMore') }}
      </KButton>
    </div>

    <UploadSubmissionDialog
      :open="uploadOpen"
      :assignment-id="props.assignmentId"
      :class-id="props.classId"
      @close="uploadOpen = false"
      @done="emit('changed')"
    />
    <AssignSubmissionDialog
      v-if="assignTarget"
      :open="assignTarget !== null"
      :submission-id="assignTarget.id"
      :class-id="props.classId"
      :current-student-id="assignTarget.studentId"
      @close="closeAssignDialog"
      @done="onAssigned"
    />
    <SubmissionOcrDialog
      v-if="ocrTarget"
      :open="ocrTarget !== null"
      :submission-id="ocrTarget.id"
      @close="ocrTarget = null"
    />
  </section>
</template>
