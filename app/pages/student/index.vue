<script setup lang="ts">
import AppShell from '../../components/app/AppShell.vue'
import ResultCard from '../../components/student/ResultCard.vue'
import type { StudentResultSummary } from '../../components/student/ResultCard.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'student' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(
  () => (user.value?.role as 'student' | 'teacher' | undefined) ?? 'student',
)

useHead({ title: () => t('student.results') })

interface ResultPage {
  items: StudentResultSummary[]
  nextCursor: string | null
}

const results = ref<StudentResultSummary[]>([])
const nextCursor = ref<string | null>(null)
const loadError = ref(false)
const loadMoreError = ref(false)
const loadingMore = ref(false)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseResult(item: unknown): StudentResultSummary | null {
  if (!isRecord(item)) return null
  const id = typeof item.submissionId === 'string' ? item.submissionId : item.id
  const title = typeof item.title === 'string' ? item.title : item.assignmentTitle
  const points = typeof item.totalPoints === 'number' ? item.totalPoints : item.points
  const maxPoints = typeof item.maxPoints === 'number' ? item.maxPoints : undefined
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof points !== 'number' ||
    typeof maxPoints !== 'number'
  ) {
    return null
  }
  return {
    id,
    title,
    points,
    maxPoints,
    publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
  }
}

function parseResultPage(payload: unknown): ResultPage | null {
  const itemsRaw = isRecord(payload) ? payload.items : undefined
  if (!Array.isArray(itemsRaw)) return null
  const items = itemsRaw.flatMap((item) => {
    const parsed = parseResult(item)
    return parsed ? [parsed] : []
  })
  const cursor =
    isRecord(payload) && typeof payload.nextCursor === 'string' ? payload.nextCursor : null
  return { items, nextCursor: cursor }
}

async function loadResults(cursor: string | null, append: boolean): Promise<void> {
  if (append) {
    loadingMore.value = true
    loadMoreError.value = false
  } else {
    loadError.value = false
  }
  try {
    const headers = useRequestHeaders(['cookie'])
    const payload = await $fetch<unknown>('/api/student/results', {
      headers,
      query: cursor ? { cursor } : undefined,
    })
    const page = parseResultPage(payload)
    if (!page) {
      if (append) loadMoreError.value = true
      else loadError.value = true
      return
    }
    if (append) {
      results.value = [...results.value, ...page.items]
      nextCursor.value = page.nextCursor
      loadMoreError.value = false
    } else {
      results.value = page.items
      nextCursor.value = page.nextCursor
      loadError.value = false
    }
  } catch {
    if (append) loadMoreError.value = true
    else loadError.value = true
  } finally {
    loadingMore.value = false
  }
}

await loadResults(null, false)
</script>

<template>
  <AppShell :role="shellRole" :title="t('student.results')">
    <h1 class="text-3xl font-bold tracking-tight text-text-primary">{{ t('student.results') }}</h1>
    <p class="mt-3 max-w-2xl leading-7 text-text-secondary">{{ t('student.resultsIntro') }}</p>

    <div
      v-if="loadError"
      class="mt-8 rounded-2xl border border-status-danger bg-status-danger-bg p-6"
    >
      <h2 class="text-lg font-semibold text-status-danger">{{ t('student.errorTitle') }}</h2>
      <p class="mt-2 text-sm text-status-danger">{{ t('student.errorText') }}</p>
      <button
        type="button"
        class="mt-4 rounded-lg bg-status-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        :disabled="loadingMore"
        @click="loadResults(null, false)"
      >
        {{ t('student.errorRetry') }}
      </button>
    </div>

    <div
      v-else-if="results.length === 0"
      class="mt-8 rounded-2xl border border-border-default bg-surface-primary p-6 shadow-sm"
    >
      <h2 class="text-lg font-semibold text-text-primary">{{ t('student.emptyTitle') }}</h2>
      <p class="mt-2 text-sm text-text-secondary">{{ t('student.emptyText') }}</p>
      <NuxtLink
        to="/join"
        class="mt-4 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
      >
        {{ t('student.emptyJoin') }}
      </NuxtLink>
    </div>

    <div v-else class="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <ResultCard v-for="result in results" :key="result.id" :result="result" />
    </div>

    <div
      v-if="loadMoreError && results.length > 0"
      class="mt-8 rounded-2xl border border-status-danger bg-status-danger-bg p-6"
    >
      <h2 class="text-lg font-semibold text-status-danger">
        {{ t('student.loadMoreErrorTitle') }}
      </h2>
      <p class="mt-2 text-sm text-status-danger">{{ t('student.loadMoreErrorText') }}</p>
      <button
        v-if="nextCursor"
        type="button"
        class="mt-4 rounded-lg bg-status-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        :disabled="loadingMore"
        @click="loadResults(nextCursor, true)"
      >
        {{ t('student.errorRetry') }}
      </button>
    </div>

    <div v-if="results.length > 0 && nextCursor && !loadMoreError" class="mt-8 text-center">
      <button
        type="button"
        class="rounded-lg border border-border-default bg-surface-primary px-4 py-2 text-sm font-semibold text-text-primary hover:border-status-danger disabled:opacity-60"
        :disabled="loadingMore"
        @click="loadResults(nextCursor, true)"
      >
        {{ t('student.loadMore') }}
      </button>
    </div>
  </AppShell>
</template>
