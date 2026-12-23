<script setup lang="ts">
import { ChevronRight, FileText } from '@lucide/vue'
import { NuxtLink } from '#components'
import type { AssignmentSummary } from '../../types/korekto'
import KChip from '../ui/KChip.vue'
import KProgress from '../ui/KProgress.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    assignment: AssignmentSummary
    mobile?: boolean
  }>(),
  { mobile: false },
)

// The data model has no assignment kind (docs/data-model.md §3.3), so the chip
// carries the derived open/closed state instead.
const status = computed(() =>
  props.assignment.closed
    ? { label: t('assignments.statusClosed'), tone: 'default' as const }
    : { label: t('assignments.statusActive'), tone: 'warning' as const },
)

</script>

<template>
  <NuxtLink
    v-if="!mobile && assignment.to"
    :to="assignment.to"
    class="block"
    data-assignment-link
    :aria-label="`${assignment.title}, ${assignment.className}`"
  >
    <article
      class="hidden h-full flex-col gap-3 rounded-lg border border-border-default bg-surface-primary p-5 lg:flex"
    >
      <div class="flex items-center gap-3">
        <KChip :tone="status.tone">{{ status.label }}</KChip>
        <span class="flex-1" />
        <span class="text-tiny">{{ assignment.dueLabel }}</span>
      </div>
      <h3 class="text-[15px] font-semibold text-text-primary">{{ assignment.title }}</h3>
      <p class="text-small">
        {{ assignment.className }},
        {{
          t('common.submitted', {
            submitted: assignment.submitted,
            total: assignment.total,
          })
        }}
      </p>
      <KProgress
        :value="assignment.submitted"
        :max="assignment.total"
        :label="t('teacher.submissionsFor', { title: assignment.title })"
      />
    </article>
  </NuxtLink>

  <NuxtLink
    v-else-if="mobile && assignment.to"
    :to="assignment.to"
    class="block"
    data-mobile-assignment-link
    :aria-label="`${assignment.title}, ${assignment.className}`"
  >
    <article
      class="flex items-center gap-3 rounded-lg border border-border-default bg-surface-primary p-3.5"
      data-mobile-assignment-card
    >
      <span
        class="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface-tertiary"
      >
        <FileText :size="18" :stroke-width="2" class="text-icon-default" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-body font-semibold text-text-primary">{{ assignment.title }}</h3>
        <p class="truncate text-tiny">
          {{ assignment.className }} ·
          {{ t('common.submitted', { submitted: assignment.submitted, total: assignment.total }) }}
          · {{ assignment.dueLabel }}
        </p>
      </div>
      <ChevronRight :size="18" :stroke-width="2" class="text-text-tertiary" aria-hidden="true" />
    </article>
  </NuxtLink>
  <article
    v-else
    class="rounded-lg border border-border-default bg-surface-primary p-5"
  >
    <h3 class="text-[15px] font-semibold text-text-primary">{{ assignment.title }}</h3>
    <p class="text-small">{{ assignment.className }}</p>
  </article>
</template>
