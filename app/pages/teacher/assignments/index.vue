<script setup lang="ts">
import { ChevronRight, Plus } from '@lucide/vue'
import { NuxtLink } from '#components'
import type { UserRole } from '#shared/utils/auth'
import {
  assignmentIsClosed,
  loadTeacherAssignments,
  useAssignmentPresentation,
  type TeacherAssignmentEntry,
} from '../../../composables/useAssignments'
import AppShell from '../../../components/app/AppShell.vue'
import KButton from '../../../components/ui/KButton.vue'
import KChip from '../../../components/ui/KChip.vue'
import KIconButton from '../../../components/ui/KIconButton.vue'
import KStat from '../../../components/ui/KStat.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

type StatusFilter = 'all' | 'active' | 'closed'

const { t } = useI18n()
const { user } = useUserSession()
const { fromFetchError } = useApiError()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')

const statusFilter = ref<StatusFilter>('all')
const classFilter = ref<string>('all')

const {
  data: entries,
  error: loadError,
  pending: loading,
} = await useAsyncData('teacher-assignments-list', () => loadTeacherAssignments())

const { formatDueDate, statusChip } = useAssignmentPresentation()

const statusOptions = computed<{ value: StatusFilter; label: string }[]>(() => [
  { value: 'all', label: t('assignments.filterAll') },
  { value: 'active', label: t('assignments.statusActive') },
  { value: 'closed', label: t('assignments.statusClosed') },
])

const classOptions = computed(() => {
  const classes = new Map<string, string>()
  for (const entry of entries.value ?? []) {
    classes.set(entry.classItem.id, entry.classItem.name)
  }
  return [...classes.entries()].map(([id, name]) => ({ id, name }))
})

const filteredEntries = computed(() =>
  (entries.value ?? []).filter(({ classItem, assignment }) => {
    if (classFilter.value !== 'all' && classItem.id !== classFilter.value) return false
    if (statusFilter.value === 'all') return true
    const closed = assignmentIsClosed(assignment.dueAt)
    return statusFilter.value === 'active' ? !closed : closed
  }),
)

const stats = computed(() => {
  const list = entries.value ?? []
  const closedCount = list.filter(({ assignment }) => assignmentIsClosed(assignment.dueAt)).length
  return [
    { label: t('teacher.dashboard.totalAssignments'), value: list.length },
    { label: t('assignments.statusActive'), value: list.length - closedCount },
    { label: t('assignments.statusClosed'), value: closedCount },
    {
      label: t('teacher.submissions.stats.total'),
      value: list.reduce((sum, entry) => sum + entry.assignment.submittedCount, 0),
    },
  ]
})

const errorMessage = computed(() =>
  loadError.value ? fromFetchError(loadError.value).formError : '',
)

function metaLine(entry: TeacherAssignmentEntry): string {
  const due = entry.assignment.dueAt
    ? t('assignments.dueIn', { date: formatDueDate(entry.assignment.dueAt) })
    : t('assignments.dueOpen')
  const submitted = t('common.submitted', {
    submitted: entry.assignment.submittedCount,
    total: entry.classItem.studentCount,
  })
  return `${entry.classItem.name} · ${submitted} · ${due}`
}

useHead({ title: () => t('nav.app.assignments') })
</script>

<template>
  <AppShell :role="shellRole" :title="t('nav.app.assignments')" notification>
    <div class="flex flex-col gap-6 px-5 py-2 pb-3 lg:px-8 lg:py-7">
      <header class="flex items-center gap-3">
        <div class="min-w-0 flex-1">
          <h1 class="text-h1 text-text-primary">{{ t('nav.app.assignments') }}</h1>
          <p class="mt-1 text-small">{{ t('assignments.listSubtitle') }}</p>
        </div>
        <KButton class="hidden lg:inline-flex" data-new-assignment to="/teacher/assignments/new">
          <template #leading>
            <Plus :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('teacher.newAssignment') }}
        </KButton>
        <KIconButton
          class="lg:hidden"
          :label="t('teacher.newAssignment')"
          to="/teacher/assignments/new"
          size="lg"
          outline
          data-mobile-new-assignment
        >
          <Plus :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </header>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-assignments-stats>
        <KStat v-for="stat in stats" :key="stat.label" :label="stat.label" :value="stat.value" />
      </div>

      <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div
          role="group"
          :aria-label="t('assignments.statusFilterLabel')"
          class="flex flex-wrap items-center gap-2"
          data-assignments-status-filter
        >
          <button
            v-for="option in statusOptions"
            :key="option.value"
            type="button"
            :aria-pressed="statusFilter === option.value"
            :data-status-filter="option.value"
            class="rounded-full border px-3.5 py-2 text-label"
            :class="
              statusFilter === option.value
                ? 'border-transparent bg-surface-inverse text-text-inverse'
                : 'border-border-strong bg-surface-primary text-text-primary'
            "
            @click="statusFilter = option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <div class="flex items-center gap-2 sm:ml-auto">
          <label for="assignments-class-filter" class="sr-only">{{
            t('teacher.classLabel')
          }}</label>
          <select
            id="assignments-class-filter"
            v-model="classFilter"
            data-assignments-class-filter
            class="h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary sm:w-52"
          >
            <option value="all">{{ t('assignments.allClasses') }}</option>
            <option v-for="option in classOptions" :key="option.id" :value="option.id">
              {{ option.name }}
            </option>
          </select>
        </div>
      </div>

      <p
        v-if="loading"
        role="status"
        data-assignments-loading
        class="text-small text-text-secondary"
      >
        {{ t('assignments.loading') }}
      </p>
      <p
        v-else-if="loadError"
        role="alert"
        data-assignments-error
        class="text-small text-status-danger"
      >
        {{ errorMessage }}
      </p>
      <template v-else>
        <div
          v-if="!entries?.length"
          data-assignments-empty
          class="flex flex-col items-center gap-3 rounded-lg border border-border-default bg-surface-primary p-6 text-center"
        >
          <p class="text-small text-text-secondary">{{ t('assignments.empty') }}</p>
          <KButton to="/teacher/assignments/new">
            <template #leading>
              <Plus :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.newAssignment') }}
          </KButton>
        </div>
        <p
          v-else-if="!filteredEntries.length"
          data-assignments-filtered-empty
          class="rounded-lg border border-border-default bg-surface-primary px-5 py-8 text-center text-small text-text-secondary"
        >
          {{ t('assignments.emptyFiltered') }}
        </p>
        <ul
          v-else
          data-assignments-list
          class="flex flex-col overflow-hidden rounded-lg border border-border-default bg-surface-primary"
        >
          <li
            v-for="entry in filteredEntries"
            :key="entry.assignment.id"
            class="border-b border-border-default last:border-b-0"
          >
            <NuxtLink
              :to="`/teacher/assignments/${entry.assignment.id}`"
              data-assignment-row
              class="flex min-h-14 items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-secondary lg:gap-4 lg:px-5"
            >
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <span class="truncate text-body font-medium text-text-primary">
                  {{ entry.assignment.title }}
                </span>
                <span class="truncate text-tiny">{{ metaLine(entry) }}</span>
              </div>
              <KChip :tone="statusChip(entry.assignment.dueAt).tone">
                {{ statusChip(entry.assignment.dueAt).label }}
              </KChip>
              <ChevronRight
                :size="18"
                :stroke-width="2"
                class="shrink-0 text-text-tertiary"
                aria-hidden="true"
              />
            </NuxtLink>
          </li>
        </ul>
      </template>
    </div>
  </AppShell>
</template>
