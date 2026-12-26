<script setup lang="ts">
import AppShell from '../../../components/app/AppShell.vue'
import FeedbackCard from '../../../components/student/FeedbackCard.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'student' })

const { t, locale } = useI18n()
const route = useRoute()
const { user } = useUserSession()
const shellRole = computed(
  () => (user.value?.role as 'student' | 'teacher' | undefined) ?? 'student',
)

useHead({ title: () => t('student.results') })

interface CriterionResult {
  name: string
  points: number
  maxPoints: number | null
  feedback: string
}

interface ResultDetail {
  id: string
  title: string
  points: number
  maxPoints: number | null
  publishedAt: string | null
  publicationVersion: number | null
  feedback: string
  criteria: CriterionResult[]
  appealStatus: string | null
  appealTeacherResponse: string | null
}

const detail = ref<ResultDetail | null>(null)
const loadState = ref<'loading' | 'ok' | 'not-found' | 'error'>('loading')
const appealReason = ref('')
const appealError = ref<'missing-reason' | 'failed' | null>(null)
const appealSubmittedState = ref(false)
const appealPending = ref(false)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseCriteria(raw: unknown): CriterionResult[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!isRecord(item)) return []
    const name = typeof item.name === 'string' ? item.name : item.criterionName
    const points = typeof item.points === 'number' ? item.points : undefined
    if (typeof name !== 'string' || typeof points !== 'number') return []
    return [
      {
        name,
        points,
        maxPoints: typeof item.maxPoints === 'number' ? item.maxPoints : null,
        feedback: typeof item.feedback === 'string' ? item.feedback : '',
      },
    ]
  })
}

function parseDetail(payload: unknown): ResultDetail | null {
  const source = isRecord(payload) && isRecord(payload.result) ? payload.result : payload
  if (!isRecord(source)) return null
  const id = typeof source.submissionId === 'string' ? source.submissionId : source.id
  const title = typeof source.title === 'string' ? source.title : source.assignmentTitle
  const points = typeof source.totalPoints === 'number' ? source.totalPoints : source.points
  if (typeof id !== 'string' || typeof title !== 'string' || typeof points !== 'number') {
    return null
  }
  const appeal = isRecord(source.appeal) ? source.appeal : null
  return {
    id,
    title,
    points,
    maxPoints: typeof source.maxPoints === 'number' ? source.maxPoints : null,
    publishedAt: typeof source.publishedAt === 'string' ? source.publishedAt : null,
    publicationVersion:
      typeof source.publicationVersion === 'number' ? source.publicationVersion : null,
    feedback:
      typeof source.overallFeedback === 'string'
        ? source.overallFeedback
        : typeof source.feedback === 'string'
          ? source.feedback
          : '',
    criteria: parseCriteria(source.criteria),
    appealStatus: appeal && typeof appeal.status === 'string' ? appeal.status : null,
    appealTeacherResponse:
      appeal && typeof appeal.teacherResponse === 'string' ? appeal.teacherResponse : null,
  }
}

function isNotFound(error: unknown): boolean {
  if (!isRecord(error)) return false
  const response = isRecord(error.response) ? error.response : null
  const status =
    error.statusCode ?? error.status ?? response?.status ?? response?.statusCode ?? undefined
  return status === 404
}

async function loadDetail(): Promise<void> {
  try {
    const headers = useRequestHeaders(['cookie'])
    const payload = await $fetch<unknown>(`/api/student/results/${route.params.id}`, { headers })
    const parsed = parseDetail(payload)
    if (!parsed) {
      loadState.value = 'not-found'
      return
    }
    detail.value = parsed
    loadState.value = 'ok'
  } catch (error) {
    loadState.value = isNotFound(error) ? 'not-found' : 'error'
  }
}

await loadDetail()

const showAppealForm = computed(
  () =>
    loadState.value === 'ok' &&
    detail.value !== null &&
    !detail.value.appealStatus &&
    !appealSubmittedState.value,
)

async function submitAppeal(): Promise<void> {
  if (!detail.value || !appealReason.value.trim()) {
    appealError.value = 'missing-reason'
    return
  }
  appealPending.value = true
  try {
    await $fetch(`/api/submissions/${detail.value.id}/appeals`, {
      method: 'POST',
      body: { reason: appealReason.value.trim() },
    })
    appealSubmittedState.value = true
  } catch {
    appealError.value = 'failed'
  } finally {
    appealPending.value = false
  }
}

function publishedLabel(): string | null {
  if (!detail.value?.publishedAt) return null
  const date = new Date(detail.value.publishedAt)
  if (Number.isNaN(date.getTime())) return null
  return t('student.publishedAt', {
    date: new Intl.DateTimeFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).format(date),
  })
}

function appealStatusLabel(): string | null {
  const status = detail.value?.appealStatus
  if (!status) return null
  if (['open', 'under_review', 'accepted', 'dismissed'].includes(status)) {
    return t(`student.appealStatus.${status}`)
  }
  return t('student.appealStatusNote')
}
</script>

<template>
  <AppShell
    :role="shellRole"
    :title="t('student.results')"
    back-to="/student"
    :back-label="t('student.detailBack')"
  >
    <div
      v-if="loadState === 'not-found'"
      class="rounded-2xl border border-border-default bg-surface-primary p-6 shadow-sm"
    >
      <h1 class="text-2xl font-bold tracking-tight text-text-primary">
        {{ t('student.detailNotFoundTitle') }}
      </h1>
      <p class="mt-3 leading-7 text-text-secondary">{{ t('student.detailNotFoundText') }}</p>
      <NuxtLink
        to="/student"
        class="mt-4 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
      >
        {{ t('student.detailBack') }}
      </NuxtLink>
    </div>

    <div
      v-else-if="loadState === 'error'"
      class="rounded-2xl border border-status-danger bg-status-danger-bg p-6"
    >
      <h1 class="text-2xl font-bold tracking-tight text-status-danger">
        {{ t('student.errorTitle') }}
      </h1>
      <p class="mt-3 leading-7 text-status-danger">{{ t('student.errorText') }}</p>
      <button
        type="button"
        class="mt-4 rounded-lg bg-status-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        @click="loadDetail"
      >
        {{ t('student.errorRetry') }}
      </button>
    </div>

    <div
      v-else-if="loadState === 'loading'"
      class="rounded-2xl border border-border-default bg-surface-primary p-6 shadow-sm"
    >
      <p class="text-sm text-text-secondary">{{ t('student.loading') }}</p>
    </div>

    <div v-else-if="detail" class="flex flex-col gap-6">
      <div>
        <h1 class="text-3xl font-bold tracking-tight text-text-primary">{{ detail.title }}</h1>
        <p class="mt-3 text-sm font-semibold text-text-primary">
          <template v-if="detail.maxPoints !== null">
            {{ t('student.score', { points: detail.points, maxPoints: detail.maxPoints }) }}
          </template>
          <template v-else>
            {{ t('student.scorePointsOnly', { points: detail.points }) }}
          </template>
        </p>
        <p v-if="publishedLabel()" class="mt-2 text-sm text-text-secondary">
          {{ publishedLabel() }}
        </p>
        <p v-if="detail.publicationVersion !== null" class="mt-2 text-sm text-text-secondary">
          {{ t('student.publicationVersion', { version: detail.publicationVersion }) }}
        </p>
      </div>

      <FeedbackCard v-if="detail.feedback" :feedback="detail.feedback" />

      <section
        v-if="detail.criteria.length > 0"
        class="rounded-2xl border border-border-default bg-surface-primary p-5 shadow-sm"
      >
        <h2 class="text-sm font-semibold text-text-primary">{{ t('student.criteriaTitle') }}</h2>
        <ul class="mt-3 flex flex-col gap-3">
          <li
            v-for="(criterion, index) in detail.criteria"
            :key="index"
            class="border-t border-border-default pt-3 first:border-t-0 first:pt-0"
          >
            <p class="text-sm font-semibold text-text-primary">
              {{ criterion.name }}
              <span class="ml-2 font-normal text-text-secondary">
                <template v-if="criterion.maxPoints !== null">
                  {{
                    t('student.score', { points: criterion.points, maxPoints: criterion.maxPoints })
                  }}
                </template>
                <template v-else>
                  {{ t('student.scorePointsOnly', { points: criterion.points }) }}
                </template>
              </span>
            </p>
            <p v-if="criterion.feedback" class="mt-1 text-sm text-text-secondary">
              {{ criterion.feedback }}
            </p>
          </li>
        </ul>
      </section>

      <div
        v-if="appealSubmittedState"
        class="rounded-2xl border border-border-default bg-surface-primary p-5 shadow-sm"
      >
        <p class="text-sm font-semibold text-text-primary">{{ t('student.appealSubmitted') }}</p>
      </div>

      <div
        v-else-if="appealStatusLabel()"
        class="rounded-2xl border border-border-default bg-surface-primary p-5 shadow-sm"
      >
        <p class="text-sm font-semibold text-text-primary">{{ appealStatusLabel() }}</p>
        <div v-if="detail.appealTeacherResponse" class="mt-3 border-t border-border-default pt-3">
          <p class="text-sm font-semibold text-text-primary">
            {{ t('student.appealTeacherResponseLabel') }}
          </p>
          <p class="mt-1 text-sm text-text-secondary">{{ detail.appealTeacherResponse }}</p>
        </div>
        <p v-else class="mt-2 text-sm text-text-secondary">{{ t('student.appealStatusNote') }}</p>
      </div>

      <form
        v-else-if="showAppealForm"
        class="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-primary p-5 shadow-sm"
        @submit.prevent="submitAppeal"
      >
        <h2 class="text-sm font-semibold text-text-primary">{{ t('student.appealTitle') }}</h2>
        <p class="text-sm text-text-secondary">{{ t('student.appealText') }}</p>
        <div>
          <label for="appeal-reason" class="block text-sm font-medium text-text-primary">{{
            t('student.appealReasonLabel')
          }}</label>
          <textarea
            id="appeal-reason"
            v-model="appealReason"
            rows="4"
            class="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface-primary px-3 py-2 text-text-primary outline-none focus:ring-2 focus:ring-teal-600"
            :aria-invalid="Boolean(appealError)"
          />
        </div>
        <p v-if="appealError === 'missing-reason'" role="alert" class="text-sm text-status-danger">
          {{ t('student.appealReasonRequired') }}
        </p>
        <p v-else-if="appealError === 'failed'" role="alert" class="text-sm text-status-danger">
          {{ t('student.appealFailed') }}
        </p>
        <button
          type="submit"
          class="rounded-lg bg-teal-700 px-4 py-2.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          :disabled="appealPending"
        >
          {{ t('student.appealSubmit') }}
        </button>
      </form>
    </div>
  </AppShell>
</template>
