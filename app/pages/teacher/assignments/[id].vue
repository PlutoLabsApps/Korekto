<script setup lang="ts">
<<<<<<< HEAD
import { CloudUpload, PencilLine, Sparkles, Trash2 } from '@lucide/vue'
import type { UserRole } from '#shared/utils/auth'
import { useAssignmentPresentation, type AssignmentDto } from '../../../composables/useAssignments'
import AppSectionHeader from '../../../components/app/AppSectionHeader.vue'
import AppShell from '../../../components/app/AppShell.vue'
import CreateAssignmentDialog from '../../../components/teacher/CreateAssignmentDialog.vue'
import SubmissionTable from '../../../components/teacher/SubmissionTable.vue'
import KButton from '../../../components/ui/KButton.vue'
import KChip from '../../../components/ui/KChip.vue'
import KIconButton from '../../../components/ui/KIconButton.vue'
=======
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
>>>>>>> 34a508e (feat(submissions-ui): add upload, assign and download to the assignment detail page)
import KStat from '../../../components/ui/KStat.vue'
import { teacherFixture } from '../../../fixtures/teacher'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t, locale } = useI18n()
const { user } = useUserSession()
const { fromFetchError } = useApiError()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')
const { fromFetchError } = useApiError()

const route = useRoute()
const isReview = computed(() => route.path.includes('/review/'))
const assignmentId = computed(() => String(route.params.id ?? ''))

<<<<<<< HEAD
const assignmentId = computed(() => String(route.params.id ?? ''))
// TODO(T13): submissions arrive with the upload wave; until then this link and
// the submission-gated blocks below stay hidden instead of showing fixture data.
const reviewPathForAssignment = computed(
  () => `/teacher/assignments/${assignmentId.value}/review/eliska-prochazkova`,
)
const {
  data: assignmentData,
  error: assignmentError,
  pending: assignmentPending,
  refresh: refreshAssignment,
} = await useFetch<{ assignment: AssignmentDto }>(() => `/api/assignments/${assignmentId.value}`)
const assignment = computed(() => assignmentData.value?.assignment ?? null)
const hasSubmissions = computed(() => (assignment.value?.submittedCount ?? 0) > 0)
const deletePending = ref(false)
const deleteError = ref<string | null>(null)
const assignmentErrorMessage = computed(() => {
  if (!assignmentError.value) return null
  return assignmentError.value.statusCode === 404 ? t('errors.notFound') : t('errors.unexpected')
})
const editOpen = ref(false)

const { formatDueDate, formatPointsForLocale, statusChip } = useAssignmentPresentation()

const metaLine = computed(() => {
  const current = assignment.value
  if (!current) return ''
  const dueDate = formatDueDate(current.dueAt)
  return dueDate
    ? t('teacher.assignmentMeta', {
        className: current.className,
        maxPoints: current.maxPoints,
        dueDate,
      })
    : t('teacher.assignmentMetaNoDue', {
        className: current.className,
        maxPoints: current.maxPoints,
      })
})

async function deleteAssignment() {
  const current = assignment.value
  if (!current) return
  if (!window.confirm(t('assignments.deleteConfirm'))) return
  deletePending.value = true
  deleteError.value = null
  try {
    await $fetch(`/api/assignments/${current.id}`, { method: 'DELETE' })
    await navigateTo('/teacher')
  } catch (error) {
    deleteError.value = fromFetchError(error).formError
  } finally {
    deletePending.value = false
  }
}

async function onAssignmentSaved() {
  editOpen.value = false
  await refreshAssignment()
}

useHead({ title: () => assignment.value?.title ?? t('nav.app.assignments') })
=======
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
>>>>>>> 34a508e (feat(submissions-ui): add upload, assign and download to the assignment detail page)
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
<<<<<<< HEAD
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="text-h1 text-text-primary">
              {{ assignment?.title ?? t('nav.app.assignments') }}
            </h1>
            <KChip
              v-if="assignment"
              data-assignment-status
              :tone="statusChip(assignment.dueAt).tone"
            >
              {{ statusChip(assignment.dueAt).label }}
            </KChip>
          </div>
          <p v-if="assignment" class="text-small">{{ metaLine }}</p>
          <p v-if="assignmentPending" role="status" data-assignment-loading class="text-small">
            {{ t('assignments.loading') }}
          </p>
          <p v-if="assignmentErrorMessage" role="alert" class="text-small text-status-danger">
            {{ assignmentErrorMessage }}
          </p>
          <p v-if="deleteError" role="alert" class="text-small text-status-danger">
            {{ deleteError }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <KButton
            kind="secondary"
            data-edit-assignment
            :disabled="!assignment"
            @click="editOpen = true"
          >
            <template #leading>
              <PencilLine :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.edit') }}
          </KButton>
          <KIconButton
            :label="t('assignments.deleteAssignment')"
            size="lg"
            outline
            data-delete-assignment
            :disabled="!assignment || deletePending"
            @click="deleteAssignment"
          >
            <Trash2 :size="18" :stroke-width="2" aria-hidden="true" />
          </KIconButton>
          <KButton v-if="hasSubmissions" kind="secondary">
            <template #leading>
              <CloudUpload :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.bulkUpload') }}
          </KButton>
          <KButton v-if="hasSubmissions" :to="reviewPathForAssignment">
=======
          <h1 class="text-h1 text-text-primary" data-assignment-title>{{ headerTitle }}</h1>
          <p class="text-small" data-assignment-meta>{{ headerMeta }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <KButton :to="reviewPath">
>>>>>>> 34a508e (feat(submissions-ui): add upload, assign and download to the assignment detail page)
            <template #leading>
              <Sparkles :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.reviewSuggestions', { count: 0 }) }}
          </KButton>
        </div>
      </header>

<<<<<<< HEAD
      <div
        v-if="hasSubmissions"
        class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
        data-assignment-stats
      >
        <KStat
          v-for="stat in teacherFixture.assignment.stats"
          :key="stat.label"
          :label="stat.label"
          :value="stat.value"
          :hint="stat.hint"
        />
      </div>

      <section
        v-if="assignment"
        class="flex flex-col gap-3"
        aria-labelledby="assignment-criteria-title"
      >
        <AppSectionHeader id="assignment-criteria-title" :title="t('assignments.criteriaTitle')" />
        <ul
          v-if="assignment.criteria.length"
          data-assignment-criteria
          class="grid grid-cols-1 gap-3 lg:grid-cols-2"
        >
          <li
            v-for="criterion in assignment.criteria"
            :key="criterion.id"
            class="rounded-lg border border-border-default bg-surface-primary p-4"
          >
            <div class="flex items-center gap-3">
              <h3 class="min-w-0 flex-1 text-body font-medium text-text-primary">
                {{ criterion.name }}
              </h3>
              <span class="text-tiny text-text-tertiary">
                {{ t('teacher.maxPoints') }}: {{ formatPointsForLocale(criterion.maxPoints) }}
              </span>
            </div>
            <p v-if="criterion.description" class="mt-1.5 text-small text-text-secondary">
              {{ criterion.description }}
            </p>
          </li>
        </ul>
        <p v-else class="text-small text-text-secondary">{{ t('assignments.noCriteria') }}</p>
      </section>

      <SubmissionTable v-if="hasSubmissions" :submissions="teacherFixture.assignment.submissions" />
=======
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
>>>>>>> 34a508e (feat(submissions-ui): add upload, assign and download to the assignment detail page)
    </div>
    <CreateAssignmentDialog
      :open="editOpen"
      :assignment="assignment"
      @close="editOpen = false"
      @saved="onAssignmentSaved"
    />
  </AppShell>
</template>
