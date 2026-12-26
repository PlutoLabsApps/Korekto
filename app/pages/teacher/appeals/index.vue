<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import AppShell from '../../../components/app/AppShell.vue'
import KButton from '../../../components/ui/KButton.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t, locale } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')
const { fromFetchError } = useApiError()

type AppealStatusFilter = 'all' | 'open' | 'under_review' | 'accepted' | 'dismissed'

interface AppealItem {
  id: string
  submissionId: string
  assignmentId: string | null
  assignmentTitle: string | null
  className: string | null
  studentName: string | null
  status: string
  reason: string
  teacherResponse: string | null
  createdAt: string
}

const statusFilter = ref<AppealStatusFilter>('all')
const appeals = ref<AppealItem[]>([])
const nextCursor = ref<string | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const pendingId = ref<string | null>(null)
const actionErrors = ref<Record<string, string>>({})
const responseDrafts = ref<Record<string, string>>({})

useHead({ title: () => t('teacher.appeals.title') })

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseAppeals(payload: unknown): { items: AppealItem[]; nextCursor: string | null } {
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    return { items: [], nextCursor: null }
  }
  const items: AppealItem[] = []
  for (const raw of payload.items) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.reason !== 'string') {
      continue
    }
    items.push({
      id: raw.id,
      submissionId: typeof raw.submissionId === 'string' ? raw.submissionId : '',
      assignmentId: typeof raw.assignmentId === 'string' ? raw.assignmentId : null,
      assignmentTitle: typeof raw.assignmentTitle === 'string' ? raw.assignmentTitle : null,
      className: typeof raw.className === 'string' ? raw.className : null,
      studentName: typeof raw.studentName === 'string' ? raw.studentName : null,
      status: typeof raw.status === 'string' ? raw.status : '',
      reason: raw.reason,
      teacherResponse: typeof raw.teacherResponse === 'string' ? raw.teacherResponse : null,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    })
  }
  return {
    items,
    nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
  }
}

async function loadAppeals(append = false): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const query = new URLSearchParams()
    if (statusFilter.value !== 'all') query.set('status', statusFilter.value)
    if (append && nextCursor.value) query.set('cursor', nextCursor.value)
    const payload = await $fetch<unknown>(`/api/appeals${query.size ? `?${query}` : ''}`)
    const parsed = parseAppeals(payload)
    appeals.value = append ? [...appeals.value, ...parsed.items] : parsed.items
    nextCursor.value = parsed.nextCursor
  } catch (error) {
    loadError.value = fromFetchError(error).formError ?? t('teacher.appeals.error')
  } finally {
    loading.value = false
  }
}

function setStatusFilter(next: AppealStatusFilter): void {
  if (next === statusFilter.value) return
  statusFilter.value = next
  appeals.value = []
  nextCursor.value = null
  responseDrafts.value = {}
  actionErrors.value = {}
  void loadAppeals()
}

async function markUnderReview(appeal: AppealItem): Promise<void> {
  pendingId.value = appeal.id
  actionErrors.value = { ...actionErrors.value, [appeal.id]: '' }
  try {
    await $fetch(`/api/appeals/${appeal.id}`, {
      method: 'PATCH',
      body: { status: 'under_review' },
    })
    appeals.value = []
    nextCursor.value = null
    await loadAppeals()
  } catch (error) {
    actionErrors.value = {
      ...actionErrors.value,
      [appeal.id]: fromFetchError(error).formError ?? t('teacher.appeals.actionFailed'),
    }
  } finally {
    pendingId.value = null
  }
}

async function resolveAppeal(appeal: AppealItem, status: 'accepted' | 'dismissed'): Promise<void> {
  const teacherResponse = responseDrafts.value[appeal.id]?.trim()
  if (!teacherResponse) {
    actionErrors.value = {
      ...actionErrors.value,
      [appeal.id]: t('validation.appealTeacherResponseRequired'),
    }
    return
  }
  pendingId.value = appeal.id
  actionErrors.value = { ...actionErrors.value, [appeal.id]: '' }
  try {
    await $fetch(`/api/appeals/${appeal.id}`, {
      method: 'PATCH',
      body: { status, teacherResponse },
    })
    appeals.value = []
    nextCursor.value = null
    await loadAppeals()
  } catch (error) {
    actionErrors.value = {
      ...actionErrors.value,
      [appeal.id]: fromFetchError(error).formError ?? t('teacher.appeals.actionFailed'),
    }
  } finally {
    pendingId.value = null
  }
}

function appealStatusLabel(status: string): string {
  switch (status) {
    case 'open':
      return t('teacher.appeals.statusOpen')
    case 'under_review':
      return t('teacher.appeals.statusUnderReview')
    case 'accepted':
      return t('teacher.appeals.statusAccepted')
    case 'dismissed':
      return t('teacher.appeals.statusDismissed')
    default:
      return t('teacher.appeals.statusOpen')
  }
}

function filedLabel(appeal: AppealItem): string | null {
  const date = new Date(appeal.createdAt)
  if (Number.isNaN(date.getTime())) return null
  return t('teacher.appeals.filedAt', {
    date: new Intl.DateTimeFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).format(date),
  })
}

await loadAppeals()
</script>

<template>
  <AppShell
    :role="shellRole"
    :title="t('teacher.appeals.title')"
    back-to="/teacher"
    :back-label="t('nav.back')"
  >
    <div class="flex flex-col gap-6 p-4 lg:px-8 lg:py-6">
      <div class="flex flex-wrap items-center gap-2" data-appeals-filters>
        <KButton
          kind="secondary"
          size="sm"
          :disabled="statusFilter === 'all'"
          data-appeals-filter-all
          @click="setStatusFilter('all')"
        >
          {{ t('teacher.appeals.filterAll') }}
        </KButton>
        <KButton
          kind="secondary"
          size="sm"
          :disabled="statusFilter === 'open'"
          data-appeals-filter-open
          @click="setStatusFilter('open')"
        >
          {{ t('teacher.appeals.statusOpen') }}
        </KButton>
        <KButton
          kind="secondary"
          size="sm"
          :disabled="statusFilter === 'under_review'"
          data-appeals-filter-under-review
          @click="setStatusFilter('under_review')"
        >
          {{ t('teacher.appeals.statusUnderReview') }}
        </KButton>
        <KButton
          kind="secondary"
          size="sm"
          :disabled="statusFilter === 'accepted'"
          data-appeals-filter-accepted
          @click="setStatusFilter('accepted')"
        >
          {{ t('teacher.appeals.statusAccepted') }}
        </KButton>
        <KButton
          kind="secondary"
          size="sm"
          :disabled="statusFilter === 'dismissed'"
          data-appeals-filter-dismissed
          @click="setStatusFilter('dismissed')"
        >
          {{ t('teacher.appeals.statusDismissed') }}
        </KButton>
      </div>

      <p v-if="loading" role="status" class="text-small text-text-secondary">
        {{ t('teacher.appeals.loading') }}
      </p>
      <p v-else-if="loadError" role="alert" class="text-small text-status-danger" data-page-error>
        {{ loadError }}
      </p>
      <p v-else-if="appeals.length === 0" class="text-small text-text-secondary" data-appeals-empty>
        {{ t('teacher.appeals.empty') }}
      </p>

      <div v-else class="flex flex-col gap-4">
        <article
          v-for="appeal in appeals"
          :key="appeal.id"
          class="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-primary p-5 shadow-sm"
          data-appeal-item
        >
          <div class="flex flex-wrap items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="text-body font-semibold text-text-primary">
                <NuxtLink
                  v-if="appeal.assignmentId"
                  :to="`/teacher/assignments/${appeal.assignmentId}`"
                  class="text-text-primary hover:underline"
                >
                  {{ appeal.assignmentTitle ?? t('teacher.appeals.title') }}
                </NuxtLink>
                <span v-else>{{ appeal.assignmentTitle ?? t('teacher.appeals.title') }}</span>
              </h2>
              <p v-if="appeal.studentName" class="mt-1 text-small text-text-secondary">
                {{ t('teacher.appeals.student', { name: appeal.studentName }) }}
              </p>
              <p v-if="appeal.className" class="mt-1 text-small text-text-secondary">
                {{ t('teacher.appeals.className', { className: appeal.className }) }}
              </p>
              <p v-if="filedLabel(appeal)" class="mt-1 text-small text-text-secondary">
                {{ filedLabel(appeal) }}
              </p>
            </div>
            <span
              class="rounded-full border border-border-default px-2.5 py-1 text-tiny font-medium text-text-primary"
            >
              {{ appealStatusLabel(appeal.status) }}
            </span>
          </div>

          <div class="border-t border-border-default pt-3">
            <p class="text-small font-medium text-text-primary">
              {{ t('teacher.appeals.reasonLabel') }}
            </p>
            <p class="mt-1 text-small text-text-secondary">{{ appeal.reason }}</p>
          </div>

          <div v-if="appeal.teacherResponse" class="border-t border-border-default pt-3">
            <p class="text-small font-medium text-text-primary">
              {{ t('teacher.appeals.teacherResponseHeading') }}
            </p>
            <p class="mt-1 text-small text-text-secondary">{{ appeal.teacherResponse }}</p>
          </div>

          <p
            v-if="actionErrors[appeal.id]"
            role="alert"
            class="text-small text-status-danger"
            data-appeal-action-error
          >
            {{ actionErrors[appeal.id] }}
          </p>

          <div
            v-if="appeal.status === 'open'"
            class="flex flex-wrap gap-2 border-t border-border-default pt-3"
          >
            <KButton
              size="sm"
              data-appeal-under-review
              :disabled="pendingId === appeal.id"
              @click="markUnderReview(appeal)"
            >
              {{ t('teacher.appeals.markUnderReview') }}
            </KButton>
          </div>

          <div
            v-else-if="appeal.status === 'under_review'"
            class="flex flex-col gap-3 border-t border-border-default pt-3"
          >
            <div>
              <label
                :for="`appeal-response-${appeal.id}`"
                class="block text-small font-medium text-text-primary"
              >
                {{ t('teacher.appeals.responseLabel') }}
              </label>
              <textarea
                :id="`appeal-response-${appeal.id}`"
                v-model="responseDrafts[appeal.id]"
                rows="4"
                class="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface-primary px-3 py-2 text-text-primary outline-none focus:ring-2 focus:ring-teal-600"
                :aria-invalid="Boolean(actionErrors[appeal.id])"
                data-appeal-response-input
              />
            </div>
            <div class="flex flex-wrap gap-2">
              <KButton
                size="sm"
                data-appeal-accept
                :disabled="pendingId === appeal.id"
                @click="resolveAppeal(appeal, 'accepted')"
              >
                {{ t('teacher.appeals.accept') }}
              </KButton>
              <KButton
                kind="secondary"
                size="sm"
                data-appeal-dismiss
                :disabled="pendingId === appeal.id"
                @click="resolveAppeal(appeal, 'dismissed')"
              >
                {{ t('teacher.appeals.dismiss') }}
              </KButton>
            </div>
          </div>
        </article>

        <KButton
          v-if="nextCursor"
          kind="secondary"
          size="sm"
          data-appeals-load-more
          @click="loadAppeals(true)"
        >
          {{ t('teacher.appeals.loadMore') }}
        </KButton>
      </div>
    </div>
  </AppShell>
</template>
