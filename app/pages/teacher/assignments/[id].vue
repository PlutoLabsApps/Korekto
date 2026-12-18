<script setup lang="ts">
import { Sparkles } from '@lucide/vue'
import type { UserRole } from '#shared/utils/auth'
import { toSubmissionDisplayGroup } from '#shared/utils/submission-states'
import type {
  AssignmentDetailDto,
  SubmissionDto,
  SubmissionListResponse,
} from '~/types/submissions'
import AppShell from '../../../components/app/AppShell.vue'
import SubmissionPanel from '../../../components/teacher/SubmissionPanel.vue'
import KButton from '../../../components/ui/KButton.vue'
import KStat from '../../../components/ui/KStat.vue'
import { teacherFixture } from '../../../fixtures/teacher'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t, locale } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')
const { fromFetchError } = useApiError()

const reviewPath = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'
const route = useRoute()
const isReview = computed(() => route.path.includes('/review/'))
const assignmentId = computed(() => String(route.params.id ?? ''))

const assignment = ref<AssignmentDetailDto | null>(null)
const submissions = ref<SubmissionDto[]>([])
const nextCursor = ref<string | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

useHead({ title: () => assignment.value?.title ?? teacherFixture.assignment.title })

async function loadInitial() {
  loading.value = true
  loadError.value = null
  try {
    const [assignmentResponse, listResponse] = await Promise.all([
      $fetch<{ assignment: AssignmentDetailDto }>(`/api/assignments/${assignmentId.value}`),
      $fetch<SubmissionListResponse>(`/api/assignments/${assignmentId.value}/submissions`),
    ])
    assignment.value = assignmentResponse.assignment
    submissions.value = listResponse.items
    nextCursor.value = listResponse.nextCursor
  } catch (error) {
    loadError.value = fromFetchError(error).formError
  } finally {
    loading.value = false
  }
}

async function loadMore() {
  const cursor = nextCursor.value
  if (!cursor) return
  try {
    const list = await $fetch<SubmissionListResponse>(
      `/api/assignments/${assignmentId.value}/submissions?cursor=${encodeURIComponent(cursor)}`,
    )
    submissions.value = [...submissions.value, ...list.items]
    nextCursor.value = list.nextCursor
  } catch (error) {
    loadError.value = fromFetchError(error).formError
  }
}

onMounted(loadInitial)

const headerTitle = computed(() => assignment.value?.title ?? teacherFixture.assignment.title)
const headerMeta = computed(() =>
  assignment.value
    ? t('teacher.assignmentMeta', {
        className: assignment.value.className,
        maxPoints: assignment.value.maxPoints,
        dueDate: formatDueDate(assignment.value.dueAt),
      })
    : t('teacher.assignmentMeta', {
        className: teacherFixture.assignment.className,
        maxPoints: teacherFixture.assignment.maxPoints,
        dueDate: teacherFixture.assignment.dueDate,
      }),
)

const stats = computed(() => {
  const groups = submissions.value.map((submission) => toSubmissionDisplayGroup(submission.status))
  return [
    {
      label: t('teacher.submissions.stats.total'),
      // assignment.submittedCount stays 0 until T26 wires the count; the list
      // is the only real source for now.
      value: submissions.value.length,
    },
    {
      label: t('teacher.submissions.stats.inProgress'),
      value: groups.filter((group) => group === 'in_progress').length,
    },
    {
      label: t('teacher.submissions.stats.needsReview'),
      value: groups.filter((group) => group === 'needs_review').length,
    },
    {
      label: t('teacher.submissions.stats.published'),
      value: groups.filter((group) => group === 'published').length,
    },
  ]
})

function formatDueDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  })
}
</script>

<template>
  <NuxtPage v-if="isReview" />
  <AppShell
    v-else
    :role="shellRole"
    :title="t('nav.app.assignments')"
    back-to="/teacher"
    :back-label="t('nav.back')"
  >
    <div class="flex flex-col gap-6 p-4 lg:px-8 lg:py-6">
      <header class="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <h1 class="text-h1 text-text-primary" data-assignment-title>{{ headerTitle }}</h1>
          <p class="text-small" data-assignment-meta>{{ headerMeta }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <KButton :to="reviewPath">
            <template #leading>
              <Sparkles :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.reviewSuggestions', { count: 4 }) }}
          </KButton>
        </div>
      </header>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-assignment-stats>
        <KStat v-for="stat in stats" :key="stat.label" :label="stat.label" :value="stat.value" />
      </div>

      <p v-if="loadError && !loading" class="text-small text-status-danger" data-page-error>
        {{ loadError }}
      </p>
      <SubmissionPanel
        v-else
        :assignment-id="assignmentId"
        :class-id="assignment?.classId ?? ''"
        :submissions="submissions"
        :next-cursor="nextCursor"
        :loading="loading"
        @changed="loadInitial"
        @load-more="loadMore"
      />
    </div>
  </AppShell>
</template>
