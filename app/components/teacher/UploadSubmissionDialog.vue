<script setup lang="ts">
import { CloudUpload, UserPlus } from '@lucide/vue'
import {
  getSubmissionBatchLimits,
  MAX_SUBMISSION_FILE_SIZE_BYTES,
  SUBMISSION_FILE_MIME_TYPES,
  SUBMISSION_MESSAGE_PARAMS,
} from '#shared/utils/submissions'
import type { FieldErrors } from '~/composables/useApiError'
import type { ClassMemberDto, SubmissionDto } from '~/types/submissions'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KHint from '../ui/KHint.vue'
import KSelect from '../ui/KSelect.vue'

const props = defineProps<{
  open: boolean
  assignmentId: string
  classId: string
}>()

const emit = defineEmits<{
  close: []
  done: []
}>()

const { t, locale } = useI18n()
const limits = getSubmissionBatchLimits(useRuntimeConfig().public.submissions.maxBatchFiles)
const numberFormat = new Intl.NumberFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US')
const formatMegabytes = (bytes: number) => numberFormat.format(bytes / (1024 * 1024))
const messageParams = {
  ...SUBMISSION_MESSAGE_PARAMS,
  maxBatchFiles: limits.maxBatchFiles,
  maxFileSizeBytes: formatMegabytes(MAX_SUBMISSION_FILE_SIZE_BYTES),
  maxBatchSizeBytes: formatMegabytes(limits.maxBatchSizeBytes),
}
const { translate, fromFetchError } = useApiError(messageParams)

const selected = ref<File[]>([])
const imported = ref<SubmissionDto[]>([])
const members = ref<ClassMemberDto[]>([])
const selectedStudents = ref<Record<string, string>>({})
const uploading = ref(false)
const assigning = ref(false)
const loadingMembers = ref(false)
const formError = ref<string | null>(null)
const fieldErrors = ref<FieldErrors>({})
const assigningStep = computed(() => imported.value.length > 0)
const allAssigned = computed(
  () =>
    imported.value.length > 0 &&
    imported.value.every((submission) => Boolean(selectedStudents.value[submission.id])),
)
function clearErrors() {
  formError.value = null
  fieldErrors.value = {}
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    selected.value = []
    imported.value = []
    members.value = []
    selectedStudents.value = {}
    clearErrors()
  },
  { immediate: true },
)

function onFilesChange(event: Event) {
  selected.value = [...((event.target as HTMLInputElement).files ?? [])]
  clearErrors()
}

function validateFiles(): boolean {
  clearErrors()
  if (selected.value.length === 0) {
    formError.value = translate('validation.submissionFileRequired')
    return false
  }
  if (selected.value.length > limits.maxBatchFiles) {
    formError.value = translate('validation.submissionBatchMax')
    return false
  }
  for (const file of selected.value) {
    if (!(SUBMISSION_FILE_MIME_TYPES as readonly string[]).includes(file.type)) {
      fieldErrors.value.file = translate('validation.submissionFileType')
      return false
    }
    if (file.size === 0) {
      fieldErrors.value.file = translate('validation.submissionFileSize')
      return false
    }
    if (file.size > MAX_SUBMISSION_FILE_SIZE_BYTES) {
      fieldErrors.value.file = translate('errors.fileTooLarge')
      return false
    }
  }
  if (selected.value.reduce((total, file) => total + file.size, 0) > limits.maxBatchSizeBytes) {
    formError.value = translate('errors.submissionBatchTooLarge')
    return false
  }
  return true
}

async function loadMembers() {
  loadingMembers.value = true
  try {
    const data = await $fetch<{ members: ClassMemberDto[] }>(
      `/api/classes/${props.classId}/members`,
    )
    members.value = data.members.filter((member) => member.status === 'active')
  } catch (error) {
    formError.value = fromFetchError(error).formError
  } finally {
    loadingMembers.value = false
  }
}

async function upload() {
  if (!validateFiles()) return
  uploading.value = true
  try {
    const body = new FormData()
    for (const file of selected.value) body.append('files', file, file.name)
    const data = await $fetch<{ submissions: SubmissionDto[] }>(
      `/api/assignments/${props.assignmentId}/submissions/bulk`,
      { method: 'POST', body },
    )
    imported.value = data.submissions
    selectedStudents.value = Object.fromEntries(
      data.submissions.map((submission) => [submission.id, submission.studentId ?? '']),
    )
    selected.value = []
    emit('done')
    await loadMembers()
  } catch (error) {
    const parsed = fromFetchError(error)
    formError.value = parsed.formError
    fieldErrors.value = parsed.fieldErrors
  } finally {
    uploading.value = false
  }
}

function finish() {
  emit('done')
  emit('close')
}

async function assign() {
  clearErrors()
  if (!allAssigned.value) {
    formError.value = translate('validation.submissionBulkAssignmentRequired')
    return
  }
  const studentIds = imported.value.map((submission) => selectedStudents.value[submission.id])
  if (new Set(studentIds).size !== studentIds.length) {
    formError.value = translate('validation.submissionStudentDuplicate')
    return
  }

  assigning.value = true
  try {
    await $fetch(`/api/assignments/${props.assignmentId}/submissions/assign`, {
      method: 'PATCH',
      body: {
        assignments: imported.value.map((submission) => ({
          submissionId: submission.id,
          studentId: selectedStudents.value[submission.id],
        })),
      },
    })
    finish()
  } catch (error) {
    const parsed = fromFetchError(error)
    formError.value = parsed.formError ?? Object.values(parsed.fieldErrors)[0] ?? null
    fieldErrors.value = parsed.fieldErrors
  } finally {
    assigning.value = false
  }
}

function submit() {
  if (assigningStep.value) return assign()
  return upload()
}
</script>

<template>
  <KDialog
    :open="props.open"
    :title="
      assigningStep
        ? t('teacher.submissions.bulkAssignDialog')
        : t('teacher.submissions.uploadDialog')
    "
    @close="emit('close')"
  >
    <form class="flex flex-col gap-4" data-upload-form @submit.prevent="submit">
      <template v-if="!assigningStep">
        <div class="flex flex-col gap-1.5">
          <label for="upload-work-files" class="text-label text-text-primary">
            {{ t('teacher.submissions.uploadFiles') }}
          </label>
          <input
            id="upload-work-files"
            type="file"
            data-upload-input
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            class="w-full cursor-pointer rounded-[10px] border border-border-strong bg-surface-primary px-3 py-2 text-body text-text-primary file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-tertiary file:px-3 file:py-1.5 file:text-small file:text-text-primary"
            @change="onFilesChange"
          />
        </div>
        <KHint>{{ t('teacher.submissions.uploadHint', messageParams) }}</KHint>
      </template>

      <div v-else class="flex flex-col gap-4" data-bulk-assign-step>
        <KHint>{{ t('teacher.submissions.bulkAssignHint') }}</KHint>
        <div
          v-for="submission in imported"
          :key="submission.id"
          class="flex flex-col gap-2 rounded-[10px] border border-border-default p-3"
          data-bulk-assign-row
        >
          <span class="truncate text-small font-medium text-text-primary">
            {{ submission.files[0]?.originalFilename }}
          </span>
          <KSelect
            :id="`bulk-student-${submission.id}`"
            v-model="selectedStudents[submission.id]"
            :label="t('teacher.submissions.assignStudent')"
            :disabled="loadingMembers || assigning"
            data-bulk-assign-student
          >
            <option value="" disabled>
              {{ loadingMembers ? t('common.loading') : t('teacher.submissions.assignPick') }}
            </option>
            <option v-for="member in members" :key="member.studentId" :value="member.studentId">
              {{ member.name }}
            </option>
          </KSelect>
        </div>
      </div>

      <p v-if="fieldErrors.file" class="text-tiny text-status-danger" data-upload-error>
        {{ fieldErrors.file }}
      </p>
      <p v-if="formError" class="text-tiny text-status-danger" data-upload-form-error>
        {{ formError }}
      </p>

      <div class="flex flex-wrap justify-end gap-2.5 pt-2">
        <KButton
          v-if="assigningStep"
          kind="ghost"
          :disabled="assigning"
          data-bulk-assign-later
          @click="finish"
        >
          {{ t('teacher.submissions.assignLater') }}
        </KButton>
        <KButton v-else kind="ghost" :disabled="uploading" @click="emit('close')">
          {{ t('common.cancel') }}
        </KButton>
        <KButton
          v-if="assigningStep"
          type="submit"
          :disabled="assigning || loadingMembers || !allAssigned"
          data-bulk-assign-submit
        >
          <template #leading>
            <UserPlus :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('teacher.submissions.bulkAssignSubmit') }}
        </KButton>
        <KButton
          v-else
          type="submit"
          :disabled="uploading || selected.length === 0"
          data-upload-submit
        >
          <template #leading>
            <CloudUpload :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('teacher.submissions.uploadSubmit') }}
        </KButton>
      </div>
    </form>
  </KDialog>
</template>
