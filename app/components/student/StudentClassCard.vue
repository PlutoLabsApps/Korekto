<script setup lang="ts">
import type { ApiClassSummary } from '../../types/korekto'
import KChip from '../ui/KChip.vue'

defineProps<{
  classItem: ApiClassSummary
}>()

const { t } = useI18n()
</script>

<template>
  <article
    data-student-class-card
    class="flex h-full flex-col gap-3 rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
  >
    <div class="flex items-center gap-3">
      <h2 class="min-w-0 flex-1 text-[17px] font-semibold text-text-primary">
        {{ classItem.name }}
      </h2>
      <KChip>{{ classItem.subject }}</KChip>
    </div>
    <p class="text-small">
      {{ t('classes.studentCount', classItem.studentCount) }}
    </p>
    <div class="h-px bg-border-default" aria-hidden="true" />
    <p class="text-tiny">
      {{
        classItem.schoolYear
          ? t('classes.schoolYearMeta', { year: classItem.schoolYear })
          : t('classes.schoolYearMissing')
      }}
    </p>
  </article>
</template>
