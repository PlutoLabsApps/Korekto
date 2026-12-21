<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import type { AiRunDto } from '#shared/utils/ai'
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
const loading = ref(true)
const loadError = ref<string | null>(null)
const pending = ref<'grade' | 'approve' | 'reject' | null>(null)
const actionError = ref<string | null>(null)
const actionSuccess = ref<string | null>(null)

const latestRun = computed(() => runs.value[0] ?? null)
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
    const [assignmentResponse, runsResponse] = await Promise.all([
      $fetch<{ assignment: AssignmentDto }>(`/api/assignments/${assignmentId.value}`),
      $fetch<{ items: AiRunDto[] }>(`/api/submissions/${submissionId.value}/ai-runs`),
    ])
    assignment.value = assignmentResponse.assignment
    runs.value = runsResponse.items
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

onMounted(loadAll)

async function runAction(
  action: 'grade' | 'approve' | 'reject',
  perform: () => Promise<unknown>,
  success: string,
) {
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
          :run="latestRun"
          :status="submission?.status ?? 'uploaded'"
          :loading="loading"
          :pending="pending"
          :action-error="actionError"
          :action-success="actionSuccess"
          @grade="onGrade"
          @approve="onApprove"
          @reject="onReject"
        />
      </main>
    </div>
  </div>
</template>
