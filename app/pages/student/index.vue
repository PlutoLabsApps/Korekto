<script setup lang="ts">
import AppShell from '../../components/app/AppShell.vue'
import ResultCard from '../../components/student/ResultCard.vue'
import KButton from '../../components/ui/KButton.vue'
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
    <div class="flex flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7">
      <header class="flex flex-col gap-1">
        <h1 class="text-h1 text-text-primary">{{ t('student.results') }}</h1>
        <p class="max-w-2xl text-small">{{ t('student.resultsIntro') }}</p>
      </header>

      <div
        v-if="loadError"
        role="alert"
        class="rounded-lg border border-status-danger bg-status-danger-bg p-4 lg:p-5"
      >
        <h2 class="text-h2 text-status-danger">{{ t('student.errorTitle') }}</h2>
        <p class="mt-2 text-small text-status-danger">{{ t('student.errorText') }}</p>
        <KButton class="mt-4" :disabled="loadingMore" @click="loadResults(null, false)">
          {{ t('student.errorRetry') }}
        </KButton>
      </div>

      <div
        v-else-if="results.length === 0"
        class="rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
      >
        <h2 class="text-h2 text-text-primary">{{ t('student.emptyTitle') }}</h2>
        <p class="mt-2 text-small">{{ t('student.emptyText') }}</p>
        <KButton to="/join" class="mt-4">
          {{ t('student.emptyJoin') }}
        </KButton>
      </div>

      <div v-else class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ResultCard v-for="result in results" :key="result.id" :result="result" />
      </div>

      <div
        v-if="loadMoreError && results.length > 0"
        role="alert"
        class="rounded-lg border border-status-danger bg-status-danger-bg p-4 lg:p-5"
      >
        <h2 class="text-h2 text-status-danger">
          {{ t('student.loadMoreErrorTitle') }}
        </h2>
        <p class="mt-2 text-small text-status-danger">{{ t('student.loadMoreErrorText') }}</p>
        <KButton
          v-if="nextCursor"
          class="mt-4"
          :disabled="loadingMore"
          @click="loadResults(nextCursor, true)"
        >
          {{ t('student.errorRetry') }}
        </KButton>
      </div>

      <KButton
        v-if="results.length > 0 && nextCursor && !loadMoreError"
        kind="secondary"
        class="self-center"
        :disabled="loadingMore"
        @click="loadResults(nextCursor, true)"
      >
        {{ t('student.loadMore') }}
      </KButton>
    </div>
  </AppShell>
</template>
