<script setup lang="ts">
import { Check, RotateCcw, Sparkles, X } from '@lucide/vue'
import type { AiRunDto } from '#shared/utils/ai'
import {
  SUBMISSION_REJECTION_CODES,
  type SubmissionRejectionCode,
  type SubmissionStatus,
} from '#shared/utils/submission-states'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KDialog from '../ui/KDialog.vue'
import KField from '../ui/KField.vue'
import KSelect from '../ui/KSelect.vue'
import StudentIdentificationPanel from './StudentIdentificationPanel.vue'

const props = defineProps<{
  run: AiRunDto | null
  status: SubmissionStatus
  loading: boolean
  pending: 'grade' | 'approve' | 'reject' | null
  actionError: string | null
  actionSuccess: string | null
}>()

const emit = defineEmits<{
  grade: []
  approve: []
  reject: [payload: { code: SubmissionRejectionCode; reason: string }]
}>()

const { t, locale } = useI18n()

const approveOpen = ref(false)
const rejectOpen = ref(false)
const rejectCode = ref<string>('file_quality')
const rejectReason = ref('')

const statusTone = computed<'default' | 'success' | 'warning' | 'danger'>(() => {
  switch (props.status) {
    case 'approved':
      return 'success'
    case 'rejected':
      return 'danger'
    case 'needs_review':
      return 'warning'
    default:
      return 'default'
  }
})

const gradeBusy = computed(() => props.loading || props.pending !== null)
const decisionBusy = computed(() => props.loading || props.pending !== null)
const canApprove = computed(() => !gradeBusy.value && props.run?.status === 'succeeded')

const evaluatedAt = computed(() => {
  if (!props.run) return ''
  const date = new Date(props.run.createdAt)
  return date.toLocaleString(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
})

const rejectCodeOptions = computed(() =>
  SUBMISSION_REJECTION_CODES.map((code) => ({
    value: code,
    label: t(`rejectionCode.${code}`),
  })),
)

function openReject() {
  rejectCode.value = 'file_quality'
  rejectReason.value = ''
  rejectOpen.value = true
}

function confirmApprove() {
  approveOpen.value = false
  emit('approve')
}

function submitReject() {
  const reason = rejectReason.value.trim()
  if (!reason) return
  rejectOpen.value = false
  emit('reject', { code: rejectCode.value as SubmissionRejectionCode, reason })
}
</script>

<template>
  <aside
    :aria-label="t('teacher.aiSuggestion')"
    class="mt-3 flex w-full flex-col gap-3 bg-transparent lg:mt-0 lg:h-full lg:w-[400px] lg:shrink-0 lg:gap-4 lg:overflow-y-auto lg:border-l lg:border-border-default lg:bg-surface-primary lg:p-5"
    data-review-panel
  >
    <header class="flex items-center gap-2">
      <h2 class="flex-1 text-label text-text-primary">{{ t('teacher.aiSuggestion') }}</h2>
      <KChip :tone="statusTone" data-status-chip>
        {{ t(`submissionStatus.${props.status}`) }}
      </KChip>
    </header>

    <div class="flex items-start gap-2.5 rounded-md bg-surface-tertiary p-3" data-ai-notice>
      <Sparkles
        :size="16"
        :stroke-width="2"
        class="mt-0.5 shrink-0 text-text-secondary"
        aria-hidden="true"
      />
      <p class="text-small text-text-secondary">{{ t('teacher.aiNotice') }}</p>
    </div>

    <StudentIdentificationPanel
      v-if="props.run"
      :key="props.run.id"
      :submission-id="props.run.submissionId"
    />

    <p
      v-if="props.actionError"
      role="alert"
      class="rounded-md bg-status-danger-bg p-2.5 text-small text-status-danger"
      data-action-error
    >
      {{ props.actionError }}
    </p>
    <p
      v-if="props.actionSuccess"
      role="status"
      class="rounded-md bg-status-success-bg p-2.5 text-small text-status-success"
      data-action-success
    >
      {{ props.actionSuccess }}
    </p>

    <div class="flex items-center gap-2.5" data-panel-actions>
      <KButton
        kind="secondary"
        size="sm"
        :disabled="gradeBusy"
        data-grade-button
        @click="emit('grade')"
      >
        <template #leading>
          <RotateCcw :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ props.run ? t('ai.reGrade') : t('ai.grade') }}
      </KButton>
      <KChip tone="default" data-run-badge>
        {{ props.run ? `${props.run.provider} · ${props.run.model}` : t('ai.empty') }}
      </KChip>
    </div>

    <p v-if="props.loading" class="text-small text-text-secondary" data-panel-loading>
      {{ t('common.loading') }}
    </p>
    <p v-else-if="!props.run" class="text-small text-text-secondary" data-ai-empty>
      {{ t('ai.empty') }}
    </p>

    <template v-else>
      <div class="flex items-center gap-2" data-run-meta>
        <KChip tone="default" data-run-version>
          {{ t('ai.runVersion', { version: props.run.version }) }}
        </KChip>
        <span class="text-tiny text-text-secondary">{{ evaluatedAt }}</span>
      </div>

      <div
        v-if="props.run.status === 'failed'"
        role="alert"
        class="rounded-md bg-status-danger-bg p-3 text-small text-status-danger"
        data-run-failed
      >
        {{ t(props.run.errorCode ?? 'errors.unexpected') }}
      </div>

      <template v-else>
        <section
          v-if="props.run.recognizedText"
          class="flex flex-col gap-2 rounded-lg border border-border-default bg-surface-primary p-3.5"
          aria-labelledby="recognized-text-title"
          data-recognized-text
        >
          <h3 id="recognized-text-title" class="text-label text-text-primary">
            {{ t('ai.recognizedText') }}
          </h3>
          <p
            class="rounded-md bg-surface-secondary p-3 text-small whitespace-pre-wrap text-text-primary"
          >
            {{ props.run.recognizedText }}
          </p>
        </section>

        <section
          class="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5"
          aria-labelledby="criteria-suggestions-title"
          data-criteria
        >
          <h3 id="criteria-suggestions-title" class="text-label text-text-primary">
            {{ t('ai.criteria') }}
          </h3>
          <ul class="flex flex-col gap-2">
            <li
              v-for="criterion in props.run.criteria"
              :key="criterion.criterionId"
              class="flex flex-col gap-1 rounded-md border border-border-default bg-surface-primary p-3"
              data-criterion
            >
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-small font-medium text-text-primary">{{ criterion.name }}</h4>
                <KChip :tone="criterion.uncertain ? 'warning' : 'success'" data-confidence-chip>
                  {{ criterion.uncertain ? t('ai.uncertain') : t('ai.confident') }}
                </KChip>
              </div>
              <p class="text-small text-text-primary" data-criterion-score>
                {{ criterion.score }} / {{ criterion.maxPoints }}
              </p>
              <p class="text-tiny text-text-secondary" data-criterion-feedback>
                {{ criterion.feedback }}
              </p>
              <p
                v-if="criterion.uncertain && criterion.uncertaintyReason"
                class="text-tiny text-status-warning"
                data-criterion-uncertainty
              >
                {{ t(criterion.uncertaintyReason) }}
              </p>
            </li>
          </ul>
        </section>

        <section
          class="flex flex-col gap-2 rounded-lg border border-border-default bg-surface-primary p-3.5"
          aria-labelledby="overall-feedback-title"
          data-overall-feedback
        >
          <h3 id="overall-feedback-title" class="text-label text-text-primary">
            {{ t('ai.overallFeedback') }}
          </h3>
          <p class="rounded-md bg-surface-secondary p-3 text-body text-text-primary">
            {{ props.run.overallFeedback }}
          </p>
        </section>
      </template>
    </template>

    <div
      class="sticky bottom-0 flex flex-col gap-2.5 border-t border-border-default bg-surface-primary px-4 pt-3 pb-2.5 lg:static lg:mt-auto lg:px-0 lg:pt-4 lg:pb-0"
      data-review-actions
    >
      <KButton block :disabled="!canApprove" data-approve-button @click="approveOpen = true">
        <template #leading>
          <Check :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('teacher.approve') }}
      </KButton>
      <KButton kind="ghost" block :disabled="decisionBusy" data-reject-button @click="openReject">
        {{ t('teacher.rejectSubmit') }}
      </KButton>
    </div>

    <KDialog
      :open="approveOpen"
      :title="t('teacher.approveConfirmTitle')"
      @close="approveOpen = false"
    >
      <p class="text-body text-text-secondary">{{ t('teacher.approveConfirmBody') }}</p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="props.pending !== null" @click="approveOpen = false">
          {{ t('common.cancel') }}
        </KButton>
        <KButton :disabled="props.pending !== null" data-approve-confirm @click="confirmApprove">
          {{ t('teacher.approveConfirmSubmit') }}
        </KButton>
      </div>
    </KDialog>

    <KDialog :open="rejectOpen" :title="t('teacher.rejectDialogTitle')" @close="rejectOpen = false">
      <form class="flex flex-col gap-4" data-reject-form @submit.prevent="submitReject">
        <KSelect
          id="reject-code"
          v-model="rejectCode"
          :label="t('teacher.rejectCode')"
          :options="rejectCodeOptions"
        />
        <KField
          id="reject-reason"
          v-model="rejectReason"
          multiline
          :label="t('teacher.rejectReason')"
        />
        <div class="flex justify-end gap-2.5 pt-2">
          <KButton kind="ghost" :disabled="props.pending !== null" @click="rejectOpen = false">
            {{ t('common.cancel') }}
          </KButton>
          <KButton
            type="submit"
            :disabled="props.pending !== null || !rejectReason.trim()"
            data-reject-confirm
          >
            <template #leading>
              <X :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.rejectSubmit') }}
          </KButton>
        </div>
      </form>
    </KDialog>
  </aside>
</template>
