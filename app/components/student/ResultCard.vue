<script setup lang="ts">
import { NuxtLink } from '#components'
import { ChevronRight } from '@lucide/vue'
import type { StudentResult } from '../../types/korekto'
import KChip from '../ui/KChip.vue'

defineProps<{
  result: StudentResult
}>()

const { t } = useI18n()
</script>

<template>
  <component
    :is="result.to ? NuxtLink : 'article'"
    :to="result.to"
    data-new-result
    class="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
  >
    <div class="flex items-center justify-between gap-3">
      <KChip tone="dark">{{ t('student.newBadge') }}</KChip>
      <time class="text-tiny">{{ result.shortDate }}</time>
    </div>
    <h3 class="truncate text-base font-semibold text-text-primary">{{ result.title }}</h3>
    <p class="text-small">{{ result.subject }}, {{ result.className }}</p>
    <div class="flex items-center justify-between gap-3">
      <p>
        <strong class="text-xl font-semibold text-text-primary lg:text-[22px]">
          {{ result.points }} / {{ result.maxPoints }}
        </strong>
        <span class="ml-1 text-small">{{ t('score.unit') }}</span>
      </p>
      <ChevronRight
        :size="18"
        :stroke-width="2"
        class="shrink-0 text-text-tertiary"
        aria-hidden="true"
      />
    </div>
  </component>
</template>
