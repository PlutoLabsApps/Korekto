<script setup lang="ts">
import { CloudUpload } from '@lucide/vue'
import {
  MAX_SUBMISSION_BATCH_FILES,
  MAX_SUBMISSION_FILE_SIZE_BYTES,
  SUBMISSION_FILE_MIME_TYPES,
  SUBMISSION_MESSAGE_PARAMS,
} from '#shared/utils/submissions'
import type { FieldErrors } from '~/composables/useApiError'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KHint from '../ui/KHint.vue'

const props = defineProps<{
  open: boolean
  assignmentId: string
}>()

const emit = defineEmits<{
  close: []
  done: []
}>()

const { t, locale } = useI18n()
// Group the raw byte count so the hint and oversize errors read naturally.
const messageParams = {
  ...SUBMISSION_MESSAGE_PARAMS,
  maxFileSizeBytes: new Intl.NumberFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US').format(
    MAX_SUBMISSION_FILE_SIZE_BYTES,
  ),
}
const { translate, fromFetchError } = useApiError(messageParams)

const fileInput = ref<HTMLInputElement | null>(null)
const selected = ref<File[]>([])
const uploading = ref(false)
const formError = ref<string | null>(null)
const fieldErrors = ref<FieldErrors>({})
const failures = ref<string[]>([])

function onFilesChange(event: Event) {
  selected.value = [...((event.target as HTMLInputElement).files ?? [])]
  failures.value = []
}

// Mirrors the shared upload schemas before the buffered POST.
function validate(): boolean {
  fieldErrors.value = {}
  if (selected.value.length === 0) {
    formError.value = translate('validation.submissionFileRequired')
    return false
  }
  if (selected.value.length > MAX_SUBMISSION_BATCH_FILES) {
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
  return true
}

async function submit() {
  formError.value = null
  failures.value = []
  if (!validate()) return

  uploading.value = true
  let allUploaded = true
  // One buffered POST per file; T21 adds a grouped /bulk batch. Successful
  // files leave `selected`, so a retry only re-sends the failed ones.
  for (const file of [...selected.value]) {
    const body = new FormData()
    body.append('file', file, file.name)
    try {
      await $fetch(`/api/assignments/${props.assignmentId}/submissions`, {
        method: 'POST',
        body,
      })
      selected.value = selected.value.filter((candidate) => candidate !== file)
    } catch (error) {
      allUploaded = false
      failures.value.push(file.name)
      const parsed = fromFetchError(error)
      if (parsed.formError) formError.value = parsed.formError
      fieldErrors.value = { ...fieldErrors.value, ...parsed.fieldErrors }
    }
  }
  uploading.value = false

  if (allUploaded) {
    selected.value = []
    emit('done')
    emit('close')
  }
}
</script>

<template>
  <KDialog :open="props.open" :title="t('teacher.submissions.uploadDialog')" @close="emit('close')">
    <form class="flex flex-col gap-4" data-upload-form @submit.prevent="submit">
      <div class="flex flex-col gap-1.5">
        <label for="upload-work-files" class="text-label text-text-primary">
          {{ t('teacher.submissions.uploadFiles') }}
        </label>
        <input
          id="upload-work-files"
          ref="fileInput"
          type="file"
          data-upload-input
          multiple
          accept="image/jpeg,image/png,image/webp,application/pdf"
          class="w-full cursor-pointer rounded-[10px] border border-border-strong bg-surface-primary px-3 py-2 text-body text-text-primary file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-tertiary file:px-3 file:py-1.5 file:text-small file:text-text-primary"
          @change="onFilesChange"
        />
        <p v-if="fieldErrors.file" class="text-tiny text-status-danger" data-upload-error>
          {{ fieldErrors.file }}
        </p>
        <p v-if="formError" class="text-tiny text-status-danger" data-upload-form-error>
          {{ formError }}
        </p>
      </div>
      <KHint>{{ t('teacher.submissions.uploadHint', messageParams) }}</KHint>
      <ul v-if="failures.length" class="flex flex-col gap-1" data-upload-failures>
        <li v-for="name in failures" :key="name" class="text-tiny text-status-danger">
          {{ name }}
        </li>
      </ul>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="uploading" @click="emit('close')">
          {{ t('common.cancel') }}
        </KButton>
        <KButton type="submit" :disabled="uploading || selected.length === 0" data-upload-submit>
          <template #leading>
            <CloudUpload :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('teacher.submissions.uploadSubmit') }}
        </KButton>
      </div>
    </form>
  </KDialog>
</template>
