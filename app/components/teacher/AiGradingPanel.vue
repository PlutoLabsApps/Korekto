<script setup lang="ts">
import { Check, RotateCcw, Sparkles, X } from '@lucide/vue'
import type { AiRunDto } from '#shared/utils/ai'
import type { EvaluationDto, EvaluationHistoryDto } from '#shared/utils/evaluations'
import {
  SUBMISSION_REJECTION_CODES,
  type SubmissionRejectionCode,
  type SubmissionStatus,
} from '#shared/utils/submission-states'
import type { AssignmentDto } from '~/composables/useAssignments'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KDialog from '../ui/KDialog.vue'
import KField from '../ui/KField.vue'
import KSelect from '../ui/KSelect.vue'
import KSwitch from '../ui/KSwitch.vue'
import StudentIdentificationPanel from './StudentIdentificationPanel.vue'

type PendingAction =
  'grade' | 'apply' | 'save' | 'approve' | 'reject' | 'publish' | 'publish-approved' | 'reopen'

const props = defineProps<{
  runs: AiRunDto[]
  evaluation: EvaluationDto | null
  history: EvaluationHistoryDto[]
  historyNextCursor: string | null
  rubric: AssignmentDto['criteria']
  assignmentMaxPoints: number
  evaluationSync: number
  evaluationFieldErrors: Partial<Record<string, string>>
  status: SubmissionStatus
  loading: boolean
  pending: PendingAction | null
  actionError: string | null
  actionSuccess: string | null
}>()

const emit = defineEmits<{
  grade: []
  applyAiRun: [aiRunId: string]
  saveEvaluation: [
    payload: {
      recognizedText: string
      overallFeedback: string
      criteria: {
        criterionId: string
        points: number
        feedback: string
        uncertainResolved: boolean
      }[]
    },
  ]
  approve: []
  reject: [payload: { code: SubmissionRejectionCode; reason: string }]
  publish: []
  publishApproved: []
  reopen: []
  loadMoreHistory: []
}>()

const { t, locale, te } = useI18n()

type EditorCriterion = {
  criterionId: string
  points: number | string | null
  feedback: string
  uncertainResolved: boolean
}

type EditorDraft = {
  recognizedText: string
  overallFeedback: string
  criteria: EditorCriterion[]
}

function blankDraft(): EditorDraft {
  return {
    recognizedText: '',
    overallFeedback: '',
    criteria: props.rubric.map((criterion) => ({
      criterionId: criterion.id,
      points: null,
      feedback: '',
      uncertainResolved: true,
    })),
  }
}

function draftFromEvaluation(evaluation: EvaluationDto | null): EditorDraft {
  if (!evaluation) return blankDraft()
  return {
    recognizedText: evaluation.recognizedText,
    overallFeedback: evaluation.overallFeedback,
    criteria: props.rubric.map((criterion) => {
      const stored = evaluation.criteria.find((item) => item.criterionId === criterion.id)
      return {
        criterionId: criterion.id,
        points: stored ? stored.points : null,
        feedback: stored?.feedback ?? '',
        uncertainResolved: stored?.uncertainResolved ?? true,
      }
    }),
  }
}

const draft = ref<EditorDraft>(blankDraft())
const syncedDraft = ref<string>(JSON.stringify(draft.value))
const selectedRunId = ref<string>(props.runs[0]?.id ?? '')

const approveOpen = ref(false)
const rejectOpen = ref(false)
const publishOpen = ref(false)
const publishApprovedOpen = ref(false)
const reopenOpen = ref(false)
const rejectCode = ref<string>('file_quality')
const rejectReason = ref('')

const selectedRun = computed(
  () => props.runs.find((run) => run.id === selectedRunId.value) ?? props.runs[0] ?? null,
)

watch(
  () => props.runs,
  (runs, previous) => {
    const firstRun = runs[0]
    if (!firstRun) {
      selectedRunId.value = ''
      return
    }
    const previousIds = new Set((previous ?? []).map((run) => run.id))
    if (!previousIds.has(firstRun.id) || !runs.some((run) => run.id === selectedRunId.value)) {
      selectedRunId.value = firstRun.id
    }
  },
)

watch(
  () => props.evaluationSync,
  () => {
    draft.value = draftFromEvaluation(props.evaluation)
    syncedDraft.value = JSON.stringify(draft.value)
  },
)

const isBusy = computed(() => props.loading || props.pending !== null)
const editorDirty = computed(() => JSON.stringify(draft.value) !== syncedDraft.value)

function parsePoints(value: number | string | null): number | null {
  if (value === null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const editorTotal = computed(() =>
  draft.value.criteria.reduce((sum, criterion) => {
    const points = parsePoints(criterion.points)
    return points === null ? sum : sum + points
  }, 0),
)

const editorValid = computed(() => {
  if (draft.value.criteria.length !== props.rubric.length) return false
  if (
    draft.value.criteria.some((criterion) => {
      const points = parsePoints(criterion.points)
      const rubricItem = props.rubric.find((item) => item.id === criterion.criterionId)
      return points === null || points < 0 || (rubricItem && points > rubricItem.maxPoints)
    })
  ) {
    return false
  }
  return editorTotal.value <= props.assignmentMaxPoints
})

const canSaveEvaluation = computed(
  () => props.status === 'needs_review' && editorDirty.value && editorValid.value && !isBusy.value,
)

const canApprove = computed(
  () =>
    props.status === 'needs_review' &&
    props.evaluation !== null &&
    !editorDirty.value &&
    !isBusy.value,
)

const canApplyRun = computed(
  () =>
    props.status === 'needs_review' && selectedRun.value?.status === 'succeeded' && !isBusy.value,
)

const canPublish = computed(() => props.status === 'approved' && !isBusy.value)
const canReopen = computed(
  () => ['approved', 'rejected', 'published'].includes(props.status) && !isBusy.value,
)
const canReject = computed(
  () => ['needs_review', 'approved'].includes(props.status) && !isBusy.value,
)

const statusTone = computed<'default' | 'success' | 'warning' | 'danger'>(() => {
  switch (props.status) {
    case 'approved':
    case 'published':
      return 'success'
    case 'rejected':
      return 'danger'
    case 'needs_review':
      return 'warning'
    default:
      return 'default'
  }
})

const evaluatedAt = computed(() => {
  if (!selectedRun.value) return ''
  const date = new Date(selectedRun.value.createdAt)
  return date.toLocaleString(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
})

const runSelectorOptions = computed(() =>
  props.runs.map((run) => ({
    value: run.id,
    label: `${t('ai.runVersion', { version: run.version })} · ${run.provider} · ${run.model} · ${
      run.status === 'succeeded' ? t('ai.runStatusSucceeded') : t('ai.runStatusFailed')
    }`,
  })),
)

const publishedVersion = computed(() => {
  const entry = [...props.history]
    .reverse()
    .find(
      (item) =>
        item.action === 'published' &&
        typeof item.changes.publicationVersion === 'number' &&
        item.changes.publicationVersion > 0,
    )
  return entry ? (entry.changes.publicationVersion as number) : null
})

const selectedRunIsSource = computed(
  () => !!selectedRun.value && props.evaluation?.sourceAiRunId === selectedRun.value.id,
)

const rejectCodeOptions = computed(() =>
  SUBMISSION_REJECTION_CODES.map((code) => ({
    value: code,
    label: t(`rejectionCode.${code}`),
  })),
)

function historyActionLabel(action: string): string {
  const key = `teacher.historyAction${action
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')}`
  return te(key) ? t(key) : action
}

function historyStatusText(fromStatus: string | null, toStatus: string | null): string | null {
  if (!fromStatus && !toStatus) return null
  const from = fromStatus ? t(`submissionStatus.${fromStatus}`) : ''
  const to = toStatus ? t(`submissionStatus.${toStatus}`) : ''
  return from && to ? `${from} → ${to}` : from || to || null
}

function historyChangeText(entry: EvaluationHistoryDto): string[] {
  const texts: string[] = []
  if (typeof entry.changes.publicationVersion === 'number') {
    texts.push(t('teacher.historyPublishedVersion', { version: entry.changes.publicationVersion }))
  }
  if (typeof entry.changes.totalPoints === 'number') {
    texts.push(t('teacher.historyTotalPoints', { points: entry.changes.totalPoints }))
  }
  if (typeof entry.changes.aiRunId === 'string') {
    const run = props.runs.find((item) => item.id === entry.changes.aiRunId)
    if (run) texts.push(t('ai.runVersion', { version: run.version }))
  }
  return texts
}

function openReject() {
  rejectCode.value = 'file_quality'
  rejectReason.value = ''
  rejectOpen.value = true
}

function submitReject() {
  const reason = rejectReason.value.trim()
  if (!reason) return
  rejectOpen.value = false
  emit('reject', { code: rejectCode.value as SubmissionRejectionCode, reason })
}

function submitEvaluation() {
  if (!canSaveEvaluation.value) return
  const criteria = draft.value.criteria.map((criterion) => ({
    criterionId: criterion.criterionId,
    points: parsePoints(criterion.points) ?? 0,
    feedback: criterion.feedback,
    uncertainResolved: criterion.uncertainResolved,
  }))
  emit('saveEvaluation', {
    recognizedText: draft.value.recognizedText,
    overallFeedback: draft.value.overallFeedback,
    criteria,
  })
}

function criterionError(criterionId: string, kind: 'points' | 'feedback'): string | undefined {
  const index = draft.value.criteria.findIndex((item) => item.criterionId === criterionId)
  if (index < 0) return undefined
  return (
    props.evaluationFieldErrors[`criteria.${index}.${kind}`] ??
    props.evaluationFieldErrors[`criteria.${index}`]
  )
}

function criterionPointsError(criterionId: string): string | undefined {
  const entry = draft.value.criteria.find((item) => item.criterionId === criterionId)
  const points = entry ? parsePoints(entry.points) : null
  const rubricItem = props.rubric.find((item) => item.id === criterionId)
  if (points !== null && rubricItem && points > rubricItem.maxPoints) {
    return t('validation.aiScoreExceedsCriterion')
  }
  if (points !== null && points < 0) return t('validation.aiScoreInvalid')
  return criterionError(criterionId, 'points')
}

const evaluationFieldError = (field: 'recognizedText' | 'overallFeedback') =>
  props.evaluationFieldErrors[field]

function confirmApprove() {
  approveOpen.value = false
  emit('approve')
}

function confirmPublish() {
  publishOpen.value = false
  emit('publish')
}

function confirmPublishApproved() {
  publishApprovedOpen.value = false
  emit('publishApproved')
}

function confirmReopen() {
  reopenOpen.value = false
  emit('reopen')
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
      v-if="selectedRun"
      :key="selectedRun.id"
      :submission-id="selectedRun.submissionId"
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

    <div v-if="props.runs.length" class="flex flex-col gap-2" data-run-selector>
      <KSelect
        id="ai-run-version"
        v-model="selectedRunId"
        :label="t('teacher.aiRunSelector')"
        :options="runSelectorOptions"
        :disabled="isBusy"
      />
    </div>

    <div class="flex items-center gap-2.5" data-panel-actions>
      <KButton
        kind="secondary"
        size="sm"
        :disabled="isBusy"
        data-grade-button
        @click="emit('grade')"
      >
        <template #leading>
          <RotateCcw :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ selectedRun ? t('ai.reGrade') : t('ai.grade') }}
      </KButton>
      <KChip tone="default" data-run-badge>
        {{ selectedRun ? `${selectedRun.provider} · ${selectedRun.model}` : t('ai.empty') }}
      </KChip>
    </div>

    <p v-if="props.loading" class="text-small text-text-secondary" data-panel-loading>
      {{ t('common.loading') }}
    </p>
    <p v-else-if="!selectedRun" class="text-small text-text-secondary" data-ai-empty>
      {{ t('ai.empty') }}
    </p>

    <template v-else>
      <div class="flex flex-wrap items-center gap-2" data-run-meta>
        <KChip tone="default" data-run-version>
          {{ t('ai.runVersion', { version: selectedRun.version }) }}
        </KChip>
        <KChip v-if="selectedRunIsSource" tone="warning" data-run-source>
          {{ t('teacher.runSourceWorking') }}
        </KChip>
        <KChip v-if="selectedRunIsSource && publishedVersion" tone="danger" data-run-published>
          {{ t('teacher.runPublishedVersion', { version: publishedVersion }) }}
        </KChip>
        <span class="text-tiny text-text-secondary">{{ evaluatedAt }}</span>
      </div>

      <div
        v-if="selectedRun.status === 'failed'"
        role="alert"
        class="rounded-md bg-status-danger-bg p-3 text-small text-status-danger"
        data-run-failed
      >
        {{ t(selectedRun.errorCode ?? 'errors.unexpected') }}
      </div>

      <template v-else>
        <section
          v-if="selectedRun.recognizedText"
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
            {{ selectedRun.recognizedText }}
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
              v-for="criterion in selectedRun.criteria"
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
            {{ selectedRun.overallFeedback }}
          </p>
        </section>
      </template>

      <KButton
        v-if="props.status === 'needs_review'"
        kind="secondary"
        block
        :disabled="!canApplyRun"
        data-apply-ai-run
        @click="emit('applyAiRun', selectedRun.id)"
      >
        {{ t('teacher.evaluationApplyRun') }}
      </KButton>
    </template>

    <section
      v-if="props.status === 'needs_review'"
      class="flex flex-col gap-3 rounded-lg border border-border-default bg-surface-primary p-3.5"
      aria-labelledby="evaluation-editor-title"
      data-evaluation-editor
    >
      <div class="flex items-center gap-2">
        <h3 id="evaluation-editor-title" class="flex-1 text-label text-text-primary">
          {{ t('teacher.evaluationEditor') }}
        </h3>
        <KChip v-if="editorDirty" tone="warning" data-evaluation-unsaved>
          {{ t('teacher.evaluationUnsavedChanges') }}
        </KChip>
      </div>
      <p class="text-tiny text-text-secondary">{{ t('teacher.evaluationEditorHint') }}</p>
      <form class="flex flex-col gap-3" data-evaluation-form @submit.prevent="submitEvaluation">
        <KField
          id="evaluation-recognized-text"
          v-model="draft.recognizedText"
          multiline
          :label="t('teacher.evaluationRecognizedText')"
          :error="evaluationFieldError('recognizedText')"
          data-evaluation-recognized-text
        />
        <KField
          id="evaluation-overall-feedback"
          v-model="draft.overallFeedback"
          multiline
          :label="t('teacher.evaluationOverallFeedback')"
          :error="evaluationFieldError('overallFeedback')"
          data-evaluation-overall-feedback
        />
        <ul class="flex flex-col gap-3">
          <li
            v-for="criterion in draft.criteria"
            :key="criterion.criterionId"
            class="flex flex-col gap-2 rounded-md border border-border-default bg-surface-primary p-3"
            data-evaluation-criterion
            :data-criterion-id="criterion.criterionId"
          >
            <div class="flex items-center justify-between gap-2">
              <h4 class="text-small font-medium text-text-primary">
                {{
                  rubric.find((item) => item.id === criterion.criterionId)?.name ??
                  criterion.criterionId
                }}
              </h4>
              <span class="text-tiny text-text-secondary"
                >{{ rubric.find((item) => item.id === criterion.criterionId)?.maxPoints }}
                {{ t('teacher.evaluationPoints') }}</span
              >
            </div>
            <div class="flex flex-col gap-1">
              <label
                :for="`evaluation-points-${criterion.criterionId}`"
                class="text-label text-text-primary"
                >{{ t('teacher.evaluationPoints') }}</label
              >
              <input
                :id="`evaluation-points-${criterion.criterionId}`"
                v-model="criterion.points"
                type="number"
                min="0"
                step="0.01"
                :max="rubric.find((item) => item.id === criterion.criterionId)?.maxPoints"
                class="h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
                data-evaluation-points
              />
              <p
                v-if="criterionPointsError(criterion.criterionId)"
                class="text-tiny text-status-danger"
              >
                {{ criterionPointsError(criterion.criterionId) }}
              </p>
            </div>
            <div class="flex flex-col gap-1">
              <label
                :for="`evaluation-feedback-${criterion.criterionId}`"
                class="text-label text-text-primary"
                >{{ t('teacher.evaluationCriterionFeedback') }}</label
              >
              <textarea
                :id="`evaluation-feedback-${criterion.criterionId}`"
                v-model="criterion.feedback"
                rows="2"
                class="w-full resize-y rounded-[10px] border border-border-strong bg-surface-primary px-3 py-2 text-body text-text-primary"
                data-evaluation-criterion-feedback
              />
              <p
                v-if="criterionError(criterion.criterionId, 'feedback')"
                class="text-tiny text-status-danger"
              >
                {{ criterionError(criterion.criterionId, 'feedback') }}
              </p>
            </div>
            <KSwitch
              v-if="!criterion.uncertainResolved"
              v-model="criterion.uncertainResolved"
              :label="t('teacher.evaluationUncertainResolved')"
              data-evaluation-uncertain
            />
          </li>
        </ul>
        <p
          class="text-small"
          :class="editorValid ? 'text-text-secondary' : 'text-status-danger'"
          data-evaluation-total
        >
          {{ t('teacher.evaluationTotal', { sum: editorTotal, max: props.assignmentMaxPoints }) }}
        </p>
        <KButton type="submit" block :disabled="!canSaveEvaluation" data-save-evaluation>
          {{ t('teacher.evaluationSave') }}
        </KButton>
      </form>
    </section>

    <section
      v-else-if="props.evaluation"
      class="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5"
      data-working-evaluation
    >
      <h3 class="text-label text-text-primary">{{ t('teacher.evaluationEditor') }}</h3>
      <p class="text-tiny text-text-secondary" data-working-evaluation-locked>
        {{ t('teacher.evaluationLocked') }}
      </p>
      <p
        v-if="props.evaluation.recognizedText"
        class="rounded-md bg-surface-secondary p-3 text-small whitespace-pre-wrap text-text-primary"
      >
        {{ props.evaluation.recognizedText }}
      </p>
      <ul class="flex flex-col gap-2">
        <li
          v-for="criterion in props.evaluation.criteria"
          :key="criterion.criterionId"
          class="flex flex-col gap-1 rounded-md border border-border-default bg-surface-primary p-3"
          data-working-criterion
        >
          <h4 class="text-small font-medium text-text-primary">
            {{
              rubric.find((item) => item.id === criterion.criterionId)?.name ??
              criterion.criterionId
            }}
          </h4>
          <p class="text-small text-text-primary">{{ criterion.points }}</p>
          <p class="text-tiny text-text-secondary">{{ criterion.feedback }}</p>
        </li>
      </ul>
      <p
        v-if="props.evaluation.overallFeedback"
        class="rounded-md bg-surface-secondary p-3 text-body text-text-primary"
      >
        {{ props.evaluation.overallFeedback }}
      </p>
    </section>
    <p v-else class="text-small text-text-secondary" data-evaluation-empty>
      {{ t('teacher.evaluationNoWorking') }}
    </p>

    <section
      class="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5"
      aria-labelledby="evaluation-history-title"
      data-evaluation-history
    >
      <h3 id="evaluation-history-title" class="text-label text-text-primary">
        {{ t('teacher.evaluationHistory') }}
      </h3>
      <p v-if="props.loading && !props.history.length" class="text-small text-text-secondary">
        {{ t('common.loading') }}
      </p>
      <p
        v-else-if="!props.history.length"
        class="text-small text-text-secondary"
        data-history-empty
      >
        {{ t('teacher.historyEmpty') }}
      </p>
      <ol v-else class="flex flex-col gap-2">
        <li
          v-for="entry in props.history"
          :key="entry.id"
          class="flex flex-col gap-1 rounded-md border border-border-default bg-surface-primary p-3"
          data-history-entry
          :data-history-action="entry.action"
        >
          <span class="text-small font-medium text-text-primary">{{
            historyActionLabel(entry.action)
          }}</span>
          <span class="text-tiny text-text-secondary">{{
            historyStatusText(entry.fromStatus, entry.toStatus) ?? ''
          }}</span>
          <span class="text-tiny text-text-secondary">{{
            new Date(entry.createdAt).toLocaleString(locale === 'en' ? 'en-US' : 'cs-CZ', {
              day: 'numeric',
              month: 'numeric',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          }}</span>
          <span
            v-for="(change, index) in historyChangeText(entry)"
            :key="index"
            class="text-tiny text-text-secondary"
            >{{ change }}</span
          >
        </li>
      </ol>
      <KButton
        v-if="props.historyNextCursor"
        kind="secondary"
        size="sm"
        :disabled="isBusy"
        data-history-load-more
        @click="emit('loadMoreHistory')"
      >
        {{ t('teacher.historyLoadMore') }}
      </KButton>
    </section>

    <div
      v-if="
        props.status === 'needs_review' ||
        props.status === 'approved' ||
        props.status === 'rejected' ||
        props.status === 'published'
      "
      class="sticky bottom-0 flex flex-col gap-2.5 border-t border-border-default bg-surface-primary px-4 pt-3 pb-2.5 lg:static lg:mt-auto lg:px-0 lg:pt-4 lg:pb-0"
      data-review-actions
    >
      <template v-if="props.status === 'needs_review'">
        <KButton block :disabled="!canApprove" data-approve-button @click="approveOpen = true">
          <template #leading><Check :size="16" :stroke-width="2" aria-hidden="true" /></template>
          {{ t('teacher.approve') }}
        </KButton>
        <p v-if="!canApprove && !isBusy" class="text-tiny text-text-secondary">
          {{ t('teacher.evaluationCompleteToApprove') }}
        </p>
        <KButton kind="ghost" block :disabled="!canReject" data-reject-button @click="openReject">{{
          t('teacher.rejectSubmit')
        }}</KButton>
      </template>
      <template v-if="props.status === 'approved'">
        <KButton block :disabled="!canPublish" data-publish-button @click="publishOpen = true">{{
          t('teacher.publish')
        }}</KButton>
        <KButton
          kind="secondary"
          block
          :disabled="!canPublish"
          data-publish-approved-button
          @click="publishApprovedOpen = true"
          >{{ t('teacher.publishApproved') }}</KButton
        >
        <KButton kind="ghost" block :disabled="!canReject" data-reject-button @click="openReject">{{
          t('teacher.rejectSubmit')
        }}</KButton>
        <KButton
          kind="ghost"
          block
          :disabled="!canReopen"
          data-reopen-button
          @click="reopenOpen = true"
          >{{ t('teacher.reopen') }}</KButton
        >
      </template>
      <template v-if="props.status === 'rejected' || props.status === 'published'">
        <KButton
          kind="ghost"
          block
          :disabled="!canReopen"
          data-reopen-button
          @click="reopenOpen = true"
          >{{ t('teacher.reopen') }}</KButton
        >
      </template>
    </div>

    <KDialog
      :open="approveOpen"
      :title="t('teacher.approveConfirmTitle')"
      @close="approveOpen = false"
    >
      <p class="text-body text-text-secondary">{{ t('teacher.approveConfirmBody') }}</p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="props.pending !== null" @click="approveOpen = false">{{
          t('common.cancel')
        }}</KButton>
        <KButton :disabled="props.pending !== null" data-approve-confirm @click="confirmApprove">
          {{ t('teacher.approveConfirmSubmit') }}
        </KButton>
      </div>
    </KDialog>

    <KDialog
      :open="publishOpen"
      :title="t('teacher.publishConfirmTitle')"
      @close="publishOpen = false"
    >
      <p class="text-body text-text-secondary">{{ t('teacher.publishConfirmBody') }}</p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="props.pending !== null" @click="publishOpen = false">{{
          t('common.cancel')
        }}</KButton>
        <KButton :disabled="props.pending !== null" data-publish-confirm @click="confirmPublish">
          {{ t('teacher.publishConfirmSubmit') }}
        </KButton>
      </div>
    </KDialog>

    <KDialog
      :open="publishApprovedOpen"
      :title="t('teacher.publishApprovedConfirmTitle')"
      @close="publishApprovedOpen = false"
    >
      <p class="text-body text-text-secondary">{{ t('teacher.publishApprovedConfirmBody') }}</p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton
          kind="ghost"
          :disabled="props.pending !== null"
          @click="publishApprovedOpen = false"
          >{{ t('common.cancel') }}</KButton
        >
        <KButton
          :disabled="props.pending !== null"
          data-publish-approved-confirm
          @click="confirmPublishApproved"
        >
          {{ t('teacher.publishApprovedConfirmSubmit') }}
        </KButton>
      </div>
    </KDialog>

    <KDialog
      :open="reopenOpen"
      :title="t('teacher.reopenConfirmTitle')"
      @close="reopenOpen = false"
    >
      <p class="text-body text-text-secondary">{{ t('teacher.reopenConfirmBody') }}</p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="props.pending !== null" @click="reopenOpen = false">{{
          t('common.cancel')
        }}</KButton>
        <KButton :disabled="props.pending !== null" data-reopen-confirm @click="confirmReopen">
          {{ t('teacher.reopenConfirmSubmit') }}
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
          <KButton kind="ghost" :disabled="props.pending !== null" @click="rejectOpen = false">{{
            t('common.cancel')
          }}</KButton>
          <KButton
            type="submit"
            :disabled="props.pending !== null || !rejectReason.trim()"
            data-reject-confirm
          >
            <template #leading><X :size="16" :stroke-width="2" aria-hidden="true" /></template>
            {{ t('teacher.rejectSubmit') }}
          </KButton>
        </div>
      </form>
    </KDialog>
  </aside>
</template>
