<script setup lang="ts">
import { NuxtLink } from '#components'
import { ChevronRight } from '@lucide/vue'
import type { ApiClassSummary } from '../../types/korekto'
import KChip from '../ui/KChip.vue'

defineProps<{
  classItem: ApiClassSummary
}>()

const { t } = useI18n()
</script>

<template>
  <div data-class-card>
    <NuxtLink
      :to="`/teacher/classes/${classItem.id}`"
      class="block rounded-lg focus-visible:outline-offset-4"
    >
      <article
        class="flex h-full flex-col gap-3 rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
      >
        <div class="flex items-center gap-3">
          <h2 class="min-w-0 flex-1 text-[17px] font-semibold text-text-primary">
            {{ classItem.name }}
          </h2>
          <KChip>{{ classItem.subject }}</KChip>
        </div>
        <p class="text-small">
          {{ t('classes.studentsCount', { count: classItem.studentCount }) }}
        </p>
        <div class="h-px bg-border-default" aria-hidden="true" />
        <div class="flex items-center gap-2">
          <span class="text-tiny">
            {{
              classItem.schoolYear
                ? t('classes.schoolYearMeta', { year: classItem.schoolYear })
                : t('classes.inviteHint')
            }}
          </span>
          <span class="flex-1" />
          <ChevronRight
            :size="18"
            :stroke-width="2"
            class="text-text-tertiary"
            aria-hidden="true"
          />
        </div>
      </article>
    </NuxtLink>
  </div>
</template>
