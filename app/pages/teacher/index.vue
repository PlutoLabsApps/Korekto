<script setup lang="ts">
import { Bell, Plus } from '@lucide/vue'
import type { UserRole } from '#shared/utils/auth'
import type { SubmissionDto, SubmissionListResponse } from '~/types/submissions'
import { loadTeacherAssignments, useAssignmentPresentation } from '../../composables/useAssignments'
import type { PendingReviewItem, AssignmentSummary } from '../../types/korekto'
import AppSectionHeader from '../../components/app/AppSectionHeader.vue'
import AppShell from '../../components/app/AppShell.vue'
import AssignmentCard from '../../components/teacher/AssignmentCard.vue'
import CreateAssignmentDialog from '../../components/teacher/CreateAssignmentDialog.vue'
import ReviewList from '../../components/teacher/ReviewList.vue'
import KButton from '../../components/ui/KButton.vue'
import KIconButton from '../../components/ui/KIconButton.vue'
import KStat from '../../components/ui/KStat.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t, locale } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')

const greeting = computed(() => {
  const name = user.value?.name?.trim()
  return name ? t('teacher.greeting', { name: name.split(/\s+/)[0] }) : t('teacher.greetingAnon')
})

const todayLabel = computed(() =>
  new Date().toLocaleDateString(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }),
)

const createOpen = ref(false)

const { data: assignmentEntries, error: assignmentsError } = await useAsyncData(
  'teacher-assignments',
  () => loadTeacherAssignments(),
)
const { toAssignmentCard } = useAssignmentPresentation()
const assignmentCards = computed<AssignmentSummary[]>(() =>
  (assignmentEntries.value ?? []).map(toAssignmentCard),
)
const activeAssignmentCount = computed(
  () => assignmentCards.value.filter((assignment) => !assignment.closed).length,
)
const viewAllPath = computed(() => assignmentCards.value[0]?.to ?? '/teacher/classes')

async function fetchPendingReviewsForAssignment(entry: {
  assignment: { id: string }
}): Promise<{ items: SubmissionDto[]; failed: boolean }> {
  const collected: SubmissionDto[] = []
  let cursor: string | null = null
  const seenCursors = new Set<string>()
  while (true) {
    const url: string = cursor
      ? `/api/assignments/${entry.assignment.id}/submissions?status=needs_review&cursor=${encodeURIComponent(cursor)}`
      : `/api/assignments/${entry.assignment.id}/submissions?status=needs_review`
    try {
      const headers = useRequestHeaders(['cookie'])
      const response: SubmissionListResponse = await $fetch<SubmissionListResponse>(url, {
        headers,
      })
      collected.push(...response.items)
      if (!response.nextCursor || seenCursors.has(response.nextCursor)) break
      seenCursors.add(response.nextCursor)
      cursor = response.nextCursor
    } catch {
      return { items: collected, failed: true }
    }
  }
  return { items: collected, failed: false }
}

async function loadPendingReviews(): Promise<{ items: PendingReviewItem[]; failed: boolean }> {
  const entries = assignmentEntries.value ?? []
  if (!entries.length) return { items: [], failed: false }
  const results = await Promise.all(entries.map((entry) => fetchPendingReviewsForAssignment(entry)))
  const items: PendingReviewItem[] = []
  let failed = false
  for (const [index, result] of results.entries()) {
    const entry = entries[index]
    if (!entry) continue
    if (result.failed) failed = true
    for (const submission of result.items) {
      items.push({
        id: submission.id,
        assignmentId: submission.assignmentId,
        studentName: submission.studentName,
        assignmentTitle: entry.assignment.title,
        className: entry.assignment.className,
        createdAt: submission.createdAt,
        to: `/teacher/assignments/${submission.assignmentId}/review/${submission.id}`,
      })
    }
  }
  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  return { items, failed }
}

const { data: pendingData, pending: pendingReviewsLoading } = await useAsyncData(
  'teacher-pending-reviews',
  () => loadPendingReviews(),
)
const pendingReviews = computed<PendingReviewItem[]>(() => pendingData.value?.items ?? [])
const pendingReviewsFailed = computed(() => pendingData.value?.failed ?? false)

const dashboardStats = computed(() => [
  { label: t('teacher.pendingReview'), value: pendingReviews.value.length },
  { label: t('teacher.activeAssignments'), value: activeAssignmentCount.value },
  { label: t('teacher.dashboard.totalAssignments'), value: assignmentCards.value.length },
  {
    label: t('teacher.submissions.stats.total'),
    value: assignmentCards.value.reduce((sum, assignment) => sum + assignment.submitted, 0),
  },
])

async function onAssignmentCreated(assignmentId: string) {
  await navigateTo(`/teacher/assignments/${assignmentId}`)
}

useHead({ title: () => t('teacher.dashboard.title') })
</script>

<template>
  <AppShell :role="shellRole" :title="t('nav.app.overview')" notification search>
    <div class="flex flex-col gap-6 px-5 py-2 pb-3 lg:px-8 lg:py-7">
      <header class="flex items-center gap-3">
        <div class="min-w-0 flex-1">
          <h1 class="truncate text-[20px]/[26px] font-semibold text-text-primary lg:text-h1">
            {{ greeting }}
          </h1>
          <p class="mt-0.5 text-small lg:mt-1">{{ todayLabel }}</p>
        </div>
        <span class="relative lg:hidden">
          <KIconButton :label="t('a11y.notifications')" size="lg" outline>
            <Bell :size="18" :stroke-width="2" aria-hidden="true" />
          </KIconButton>
          <span
            class="absolute top-1 right-1 size-2.5 rounded-full bg-status-danger"
            aria-hidden="true"
          />
        </span>
      </header>

      <div class="hidden grid-cols-4 gap-4 lg:grid" data-dashboard-stats>
        <KStat
          v-for="stat in dashboardStats"
          :key="stat.label"
          :label="stat.label"
          :value="stat.value"
        />
      </div>
      <div class="grid grid-cols-2 gap-3 lg:hidden" data-mobile-dashboard-stats>
        <article
          class="flex flex-col gap-1 rounded-lg border border-border-default bg-surface-primary p-3.5"
        >
          <strong class="text-h1 text-text-primary">{{ pendingReviews.length }}</strong>
          <span class="text-tiny">{{ t('teacher.pendingReview') }}</span>
        </article>
        <NuxtLink
          to="/teacher/classes"
          :aria-label="`${activeAssignmentCount} ${t('teacher.activeAssignments')}`"
          class="flex flex-col gap-1 rounded-lg border border-border-default bg-surface-primary p-3.5"
        >
          <strong class="text-h1 text-text-primary">{{ activeAssignmentCount }}</strong>
          <span class="text-tiny">{{ t('teacher.activeAssignments') }}</span>
        </NuxtLink>
      </div>

      <section class="flex flex-col gap-3" :aria-label="t('teacher.pendingReview')">
        <AppSectionHeader :title="t('teacher.pendingReview')">
          <KButton :to="viewAllPath" kind="ghost" size="sm" class="hidden lg:inline-flex">
            {{ t('teacher.viewAll') }}
          </KButton>
        </AppSectionHeader>
        <p
          v-if="pendingReviewsLoading"
          data-pending-reviews-loading
          class="text-small text-text-secondary"
        >
          {{ t('common.loading') }}
        </p>
        <p
          v-else-if="pendingReviewsFailed && !pendingReviews.length"
          role="alert"
          class="text-small text-status-danger"
        >
          {{ t('errors.unexpected') }}
        </p>
        <template v-else>
          <p v-if="pendingReviewsFailed" role="alert" class="text-small text-status-danger">
            {{ t('errors.unexpected') }}
          </p>
          <ReviewList v-if="pendingReviews.length" :reviews="pendingReviews" />
          <p v-else data-pending-reviews-empty class="text-small text-text-secondary">
            {{ t('teacher.pendingReviewEmpty') }}
          </p>
        </template>
      </section>

      <section class="flex flex-col gap-3 lg:hidden" :aria-label="t('classes.title')">
        <AppSectionHeader :title="t('classes.title')" />
        <KButton kind="secondary" size="lg" block to="/teacher/classes" data-mobile-classes-link>
          {{ t('teacher.manageClasses') }}
        </KButton>
      </section>

      <section class="flex flex-col gap-3" :aria-label="t('teacher.activeAssignments')">
        <p v-if="assignmentsError" role="alert" class="text-small text-status-danger">
          {{ t('errors.unexpected') }}
        </p>
        <AppSectionHeader :title="t('teacher.activeAssignments')">
          <KButton class="hidden lg:inline-flex" data-new-assignment @click="createOpen = true">
            <template #leading>
              <Plus :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.newAssignment') }}
          </KButton>
          <KButton class="lg:hidden" data-new-assignment-mobile @click="createOpen = true">
            <template #leading>
              <Plus :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('teacher.newAssignment') }}
          </KButton>
        </AppSectionHeader>
        <div class="hidden grid-cols-3 gap-4 lg:grid" data-assignment-grid>
          <AssignmentCard
            v-for="assignment in assignmentCards"
            :key="assignment.id"
            :assignment="assignment"
          />
        </div>
        <div class="flex flex-col gap-2 lg:hidden" data-mobile-assignments>
          <AssignmentCard v-if="assignmentCards[0]" :assignment="assignmentCards[0]" mobile />
          <KButton
            v-if="assignmentCards.length > 1"
            to="/teacher/classes"
            kind="ghost"
            size="sm"
            class="self-end"
            data-mobile-assignments-view-all
          >
            {{ t('teacher.viewAll') }}
          </KButton>
        </div>
      </section>
    </div>
    <CreateAssignmentDialog
      :open="createOpen"
      @close="createOpen = false"
      @created="onAssignmentCreated"
    />
  </AppShell>
</template>
