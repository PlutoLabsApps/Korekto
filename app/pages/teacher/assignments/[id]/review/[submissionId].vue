<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import type { AiRunDto } from '#shared/utils/ai'
import type { EvaluationDto, EvaluationHistoryDto } from '#shared/utils/evaluations'
import type { AssignmentDto } from '~/composables/useAssignments'
import type { SubmissionDto, SubmissionListResponse } from '~/types/submissions'
import AppDocumentPreview from '../../../../../components/app/AppDocumentPreview.vue'
import AppMobileNav from '../../../../../components/app/AppMobileNav.vue'
import AppSidebar from '../../../../../components/app/AppSidebar.vue'
import AppSkipLink from '../../../../../components/app/AppSkipLink.vue'
import AppTopbar from '../../../../../components/app/AppTopbar.vue'
import AiGradingPanel from '../../../../../components/teacher/AiGradingPanel.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')
const { fromFetchError } = useApiError()

const route = useRoute()
const assignmentId = computed(() => String(route.params.id ?? ''))
const submissionId = computed(() => String(route.params.submissionId ?? ''))
const assignmentPath = computed(() => `/teacher/assignments/${assignmentId.value}`)

const assignment = ref<AssignmentDto | null>(null)
const submission = ref<SubmissionDto | null>(null)
const position = ref<number | null>(null)
const total = ref<number | null>(null)
const runs = ref<AiRunDto[]>([])
const evaluation = ref<EvaluationDto | null>(null)
const history = ref<EvaluationHistoryDto[]>([])
const historyNextCursor = ref<string | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const pending = ref<
  | 'grade'
  | 'apply'
  | 'save'
  | 'approve'
  | 'reject'
  | 'publish'
  | 'publish-approved'
  | 'reopen'
  | null
>(null)
const actionError = ref<string | null>(null)
const actionSuccess = ref<string | null>(null)
const evaluationFieldErrors = ref<Partial<Record<string, string>>>({})
const evaluationSync = ref(0)

const submissionName = computed(
  () => submission.value?.studentName ?? t('teacher.submissions.assignNone'),
)
const pageLabel = computed(() =>
  position.value && total.value
    ? t('common.progress', { current: position.value, total: total.value })
    : undefined,
)
const mobileSubtitle = computed(() =>
  pageLabel.value ? `${submissionName.value} · ${pageLabel.value}` : submissionName.value,
)

useHead({ title: () => t('teacher.reviewResultWithName', { name: submissionName.value }) })

function errorText(error: unknown): string {
  const { formError, fieldErrors } = fromFetchError(error)
  return formError ?? Object.values(fieldErrors).join(' ')
}

async function locateSubmission(): Promise<void> {
  let cursor: string | null = null
  let offset = 0
  for (let page = 0; page < 10; page += 1) {
    const query: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
    const list: SubmissionListResponse = await $fetch<SubmissionListResponse>(
      `/api/assignments/${assignmentId.value}/submissions${query}`,
    )
    const index = list.items.findIndex((item) => item.id === submissionId.value)
    if (index >= 0) {
      submission.value = list.items[index]!
      position.value = offset + index + 1
      total.value = offset + list.items.length
      return
    }
    offset += list.items.length
    if (!list.nextCursor) break
    cursor = list.nextCursor
  }
}

async function loadAll(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const [assignmentResponse, runsResponse, evaluationResponse, historyResponse] =
      await Promise.all([
        $fetch<{ assignment: AssignmentDto }>(`/api/assignments/${assignmentId.value}`),
        $fetch<{ items: AiRunDto[] }>(`/api/submissions/${submissionId.value}/ai-runs`),
        $fetch<{ evaluation: EvaluationDto | null }>(
          `/api/submissions/${submissionId.value}/evaluation`,
        ),
        $fetch<{ items: EvaluationHistoryDto[]; nextCursor: string | null }>(
          `/api/submissions/${submissionId.value}/history`,
        ),
      ])
    assignment.value = assignmentResponse.assignment
    runs.value = runsResponse.items
    evaluation.value = evaluationResponse.evaluation ?? null
    history.value = historyResponse.items
    historyNextCursor.value = historyResponse.nextCursor
    evaluationSync.value += 1
    await locateSubmission()
    if (!submission.value) {
      loadError.value = t('errors.notFound')
    }
  } catch (error) {
    loadError.value = errorText(error)
  } finally {
    loading.value = false
  }
}

async function loadMoreHistory(): Promise<void> {
  if (!historyNextCursor.value) return
  loading.value = true
  try {
    const response = await $fetch<{ items: EvaluationHistoryDto[]; nextCursor: string | null }>(
      `/api/submissions/${submissionId.value}/history?cursor=${encodeURIComponent(historyNextCursor.value)}`,
    )
    history.value = [...history.value, ...response.items]
    historyNextCursor.value = response.nextCursor
  } catch (error) {
    actionError.value = errorText(error)
  } finally {
    loading.value = false
  }
}

onMounted(loadAll)

async function runAction(
  action: Exclude<typeof pending.value, null>,
  perform: () => Promise<unknown>,
  success: string,
): Promise<void> {
  pending.value = action
  actionError.value = null
  actionSuccess.value = null
  try {
    await perform()
    actionSuccess.value = success
    await loadAll()
  } catch (error) {
    actionError.value = errorText(error)
  } finally {
    pending.value = null
  }
}

function onGrade() {
  return runAction(
    'grade',
    () => $fetch(`/api/submissions/${submissionId.value}/grade`, { method: 'POST' }),
    t('ai.gradeSuccess'),
  )
}

function onApplyAiRun(aiRunId: string) {
  return runAction(
    'apply',
    () =>
      $fetch(`/api/submissions/${submissionId.value}/apply-ai-run`, {
        method: 'POST',
        body: { aiRunId },
      }),
    t('teacher.evaluationApplied'),
  )
}

function onSaveEvaluation(payload: {
  recognizedText: string
  overallFeedback: string
  criteria: { criterionId: string; points: number; feedback: string; uncertainResolved: boolean }[]
}) {
  pending.value = 'save'
  actionError.value = null
  actionSuccess.value = null
  evaluationFieldErrors.value = {}
  return (async () => {
    try {
      await $fetch(`/api/submissions/${submissionId.value}/evaluation`, {
        method: 'PUT',
        body: payload,
      })
      actionSuccess.value = t('teacher.evaluationSaved')
      await loadAll()
    } catch (error) {
      const { formError, fieldErrors } = fromFetchError(error)
      actionError.value = formError ?? t('errors.invalidInput')
      evaluationFieldErrors.value = fieldErrors
    } finally {
      pending.value = null
    }
  })()
}

function onApprove() {
  return runAction(
    'approve',
    () => $fetch(`/api/submissions/${submissionId.value}/approve`, { method: 'POST', body: {} }),
    t('teacher.approvedBanner'),
  )
}

function onReject(payload: { code: string; reason: string }) {
  return runAction(
    'reject',
    () =>
      $fetch(`/api/submissions/${submissionId.value}/reject`, { method: 'POST', body: payload }),
    t('teacher.rejectedBanner'),
  )
}

function onPublish() {
  return runAction(
    'publish',
    () => $fetch(`/api/submissions/${submissionId.value}/publish`, { method: 'POST', body: {} }),
    t('teacher.publishSuccess'),
  )
}

function onPublishApproved() {
  return runAction(
    'publish-approved',
    () =>
      $fetch(`/api/assignments/${assignmentId.value}/publish-approved`, {
        method: 'POST',
        body: {},
      }),
    t('teacher.publishApprovedSuccess'),
  )
}

function onReopen() {
  return runAction(
    'reopen',
    () => $fetch(`/api/submissions/${submissionId.value}/reopen`, { method: 'POST', body: {} }),
    t('teacher.reopenSuccess'),
  )
}
</script>

<template>
  <div class="flex min-h-dvh bg-surface-primary text-text-primary">
    <AppSkipLink />
    <AppSidebar :role="shellRole" />
    <div class="flex min-w-0 flex-1 flex-col bg-surface-secondary lg:bg-surface-primary">
      <AppTopbar
        :role="shellRole"
        :title="submissionName"
        :subtitle="assignment ? `${assignment.title}, ${assignment.className}` : undefined"
        :back-to="assignmentPath"
        :back-label="t('teacher.backToAssignment')"
        variant="review"
        :page-label="pageLabel"
      />
      <AppMobileNav
        :title="t('teacher.reviewResult')"
        :subtitle="mobileSubtitle"
        back-to="/teacher"
        :back-label="t('nav.back')"
        variant="review"
      />
      <main
        id="main-content"
        tabindex="-1"
        class="flex min-w-0 flex-1 flex-col lg:h-[calc(100dvh-60px)] lg:flex-row lg:overflow-hidden"
      >
        <h1 class="sr-only">
          {{ t('teacher.reviewResultWithName', { name: submissionName }) }}
        </h1>
        <AppDocumentPreview
          :file-name="submission?.files[0]?.originalFilename"
          variant="review"
          class="mx-4 mt-1 lg:mx-0 lg:mt-0"
        />
        <p
          v-if="loadError && !loading"
          role="alert"
          class="mx-4 mt-3 text-small text-status-danger lg:mx-0 lg:mt-0 lg:w-[400px] lg:shrink-0 lg:p-5"
          data-page-error
        >
          {{ loadError }}
        </p>
        <AiGradingPanel
          v-else
          :runs="runs"
          :evaluation="evaluation"
          :history="history"
          :history-next-cursor="historyNextCursor"
          :rubric="assignment?.criteria ?? []"
          :assignment-max-points="assignment?.maxPoints ?? 0"
          :evaluation-sync="evaluationSync"
          :evaluation-field-errors="evaluationFieldErrors"
          :status="submission?.status ?? 'uploaded'"
          :loading="loading"
          :pending="pending"
          :action-error="actionError"
          :action-success="actionSuccess"
          :publication-version="submission?.publicationVersion ?? null"
          @grade="onGrade"
          @apply-ai-run="onApplyAiRun"
          @save-evaluation="onSaveEvaluation"
          @approve="onApprove"
          @reject="onReject"
          @publish="onPublish"
          @publish-approved="onPublishApproved"
          @reopen="onReopen"
          @load-more-history="loadMoreHistory"
        />
      </main>
    </div>
  </div>
</template>
