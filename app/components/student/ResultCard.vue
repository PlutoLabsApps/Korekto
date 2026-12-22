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
    class="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
  >
    <h3 class="truncate text-base font-semibold text-text-primary">{{ result.title }}</h3>
    <p class="flex items-center justify-between gap-3">
      <strong class="text-xl font-semibold text-text-primary">
        {{ t('student.score', { points: result.points, maxPoints: result.maxPoints }) }}
      </strong>
      <ChevronRight
        :size="18"
        :stroke-width="2"
        class="shrink-0 text-text-tertiary"
        aria-hidden="true"
      />
    </p>
    <p v-if="publishedLabel(result.publishedAt)" class="text-tiny text-text-tertiary">
      {{ publishedLabel(result.publishedAt) }}
    </p>
  </NuxtLink>
</template>
