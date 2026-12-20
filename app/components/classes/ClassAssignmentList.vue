<script setup lang="ts">
import { NuxtLink } from '#components'
import type { ClassAssignment } from '../../types/korekto'
import KChip from '../ui/KChip.vue'

defineProps<{
  assignments: ClassAssignment[]
}>()

const { t } = useI18n()
</script>

<template>
  <div
    data-desktop-assignments
    class="hidden overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:block"
  >
    <component
      :is="assignment.to ? NuxtLink : 'div'"
      v-for="assignment in assignments"
      :key="assignment.id"
      :to="assignment.to"
      class="flex h-14 items-center gap-3 border-b border-border-default px-5 last:border-b-0"
    >
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="text-body font-medium text-text-primary">{{ assignment.title }}</span>
        <span class="text-tiny">
          {{
            t('common.submitted', {
              submitted: assignment.submitted,
              total: assignment.total,
            })
          }}
          · {{ assignment.dateLabel }}
        </span>
      </div>
      <KChip :tone="assignment.tone">{{ assignment.statusLabel }}</KChip>
    </component>
  </div>

  <div
    data-mobile-assignments
    class="overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:hidden"
  >
    <component
      :is="assignment.to ? NuxtLink : 'div'"
      v-for="assignment in assignments"
      :key="assignment.id"
      :to="assignment.to"
      class="flex h-14 items-center gap-2.5 border-b border-border-default px-3.5 last:border-b-0"
    >
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="truncate text-body font-medium text-text-primary">{{ assignment.title }}</span>
        <span class="truncate text-tiny">
          {{ t('common.progress', { current: assignment.submitted, total: assignment.total }) }} ·
          {{ assignment.dateLabel }}
        </span>
      </div>
      <KChip :tone="assignment.tone">{{ assignment.statusLabel }}</KChip>
    </component>
  </div>
</template>
