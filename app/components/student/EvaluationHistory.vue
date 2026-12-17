<script setup lang="ts">
import type { HistoryFixture } from '../../types/korekto'
import KTimelineItem from '../ui/KTimelineItem.vue'

defineProps<{
  items: HistoryFixture[]
}>()

const { t } = useI18n()
</script>

<template>
  <article
    class="evaluation-history flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5 lg:gap-3 lg:p-4"
    data-evaluation-history
  >
    <h2 class="text-label">{{ t('student.history') }}</h2>
    <ol class="flex flex-col gap-2.5 lg:gap-3">
      <KTimelineItem
        v-for="item in items"
        :key="`${item.title}-${item.date}`"
        :title="item.title"
        :meta="item.date"
        :current="item.current"
        :data-current="item.current ? 'true' : undefined"
      />
    </ol>
  </article>
</template>

<style scoped>
.evaluation-history :deep(li) {
  align-items: center;
}

.evaluation-history :deep(li > span) {
  margin-top: 0;
  background: var(--color-border-strong);
}

.evaluation-history :deep(li[data-current='true'] > span) {
  background: var(--color-status-success);
}

@media (width >= 1024px) {
  .evaluation-history :deep(li) {
    align-items: flex-start;
  }

  .evaluation-history :deep(li > span) {
    margin-top: 0.375rem;
    background: #c9c9c9;
  }

  .evaluation-history :deep(li[data-current='true'] > span) {
    background: var(--color-text-primary);
  }
}
</style>
