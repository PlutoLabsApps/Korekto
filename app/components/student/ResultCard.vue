<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'

export interface StudentResultSummary {
  id: string
  title: string
  points: number
  maxPoints: number
  publishedAt: string | null
}

defineProps<{ result: StudentResultSummary }>()

const { t, locale } = useI18n()

function publishedLabel(publishedAt: string | null): string | null {
  if (!publishedAt) return null
  const date = new Date(publishedAt)
  if (Number.isNaN(date.getTime())) return null
  return t('student.publishedAt', {
    date: new Intl.DateTimeFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).format(date),
  })
}
</script>

<template>
  <NuxtLink
    :to="`/student/results/${result.id}`"
    class="block rounded-lg focus-visible:outline-offset-4"
  >
    <article
      class="flex h-full flex-col gap-3 rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
    >
      <h2 class="text-[17px] font-semibold text-text-primary">{{ result.title }}</h2>
      <p class="text-h2 text-text-primary">
        {{ t('student.score', { points: result.points, maxPoints: result.maxPoints }) }}
      </p>
      <div class="mt-auto h-px bg-border-default" aria-hidden="true" />
      <div class="flex items-center gap-2">
        <p v-if="publishedLabel(result.publishedAt)" class="flex-1 text-tiny">
          {{ publishedLabel(result.publishedAt) }}
        </p>
        <span v-else class="flex-1" />
        <ChevronRight
          :size="18"
          :stroke-width="2"
          class="shrink-0 text-text-tertiary"
          aria-hidden="true"
        />
      </div>
    </article>
  </NuxtLink>
</template>
