<script setup lang="ts">
import { ScanText } from '@lucide/vue'
import type { OcrExtractionFileDto, SubmissionOcrResponse } from '~/types/ocr'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import StudentIdentificationPanel from './StudentIdentificationPanel.vue'

const props = defineProps<{
  open: boolean
  submissionId: string
}>()

const emit = defineEmits<{
  close: []
  done: []
}>()

const { t, locale } = useI18n()
const { fromFetchError } = useApiError()

const files = ref<OcrExtractionFileDto[]>([])
const loading = ref(false)
const pending = ref(false)
const formError = ref<string | null>(null)
const identificationRun = ref(0)

async function loadExtractions() {
  loading.value = true
  formError.value = null
  try {
    const data = await $fetch<SubmissionOcrResponse>(`/api/submissions/${props.submissionId}/ocr`)
    files.value = data.files
  } catch (error) {
    formError.value = fromFetchError(error).formError
  } finally {
    loading.value = false
  }
}

watch(
  [() => props.open, () => props.submissionId],
  ([open]) => {
    if (!open) return
    files.value = []
    void loadExtractions()
  },
  { immediate: true },
)

async function runOcr() {
  pending.value = true
  formError.value = null
  try {
    const data = await $fetch<SubmissionOcrResponse>(`/api/submissions/${props.submissionId}/ocr`, {
      method: 'POST',
      body: {},
    })
    files.value = data.files
    identificationRun.value += 1
    emit('done')
  } catch (error) {
    formError.value = fromFetchError(error).formError
  } finally {
    pending.value = false
  }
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
</script>

<template>
  <KDialog :open="props.open" :title="t('teacher.submissions.ocrDialog')" @close="emit('close')">
    <div class="flex flex-col gap-4" data-ocr-panel>
      <p v-if="loading" class="text-small text-text-secondary">
        {{ t('common.loading') }}
      </p>
      <p v-else-if="files.length === 0" class="text-small text-text-secondary" data-ocr-empty>
        {{ t('teacher.submissions.ocrEmpty') }}
      </p>
      <article
        v-for="file in files"
        :key="file.fileId"
        class="flex flex-col gap-2 rounded-lg border border-border-default bg-surface-primary p-4"
        data-ocr-file
      >
        <header class="flex flex-wrap items-center gap-2">
          <span class="text-body font-medium text-text-primary">
            {{ t('teacher.submissions.ocrPage', { page: file.pageOrder }) }}
          </span>
          <span class="truncate text-small text-text-secondary" :title="file.originalFilename">
            {{ file.originalFilename }}
          </span>
          <span class="text-tiny text-text-tertiary" data-ocr-meta>
            {{ t('teacher.submissions.ocrConfidence') }} {{ file.confidence }}% ·
            {{ t('teacher.submissions.ocrEngine') }} {{ file.engine }} ·
            {{ formatTimestamp(file.extractedAt) }}
          </span>
        </header>
        <pre
          class="max-h-64 overflow-auto whitespace-pre-wrap text-small text-text-primary"
          data-ocr-text
          >{{ file.text }}</pre>
      </article>
      <StudentIdentificationPanel
        :key="`identification-${identificationRun}`"
        :submission-id="props.submissionId"
        @resolved="emit('done')"
      />
      <p v-if="formError" class="text-tiny text-status-danger" data-ocr-error>
        {{ formError }}
      </p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="pending" @click="emit('close')">
          {{ t('common.cancel') }}
        </KButton>
        <KButton :disabled="pending || loading" data-ocr-run @click="runOcr">
          <template #leading>
            <ScanText :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{
            files.length === 0 ? t('teacher.submissions.ocrRun') : t('teacher.submissions.ocrRerun')
          }}
        </KButton>
      </div>
    </div>
  </KDialog>
</template>
