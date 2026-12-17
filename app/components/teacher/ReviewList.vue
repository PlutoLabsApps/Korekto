<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { NuxtLink } from '#components'
import type { SubmissionSummary } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KChip from '../ui/KChip.vue'

defineProps<{
  reviews: SubmissionSummary[]
}>()

const reviewPath = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'
</script>

<template>
  <div data-review-list>
    <div
      class="hidden overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:block"
      data-review-desktop
    >
      <NuxtLink
        v-for="review in reviews"
        :key="review.id"
        :to="review.to ?? reviewPath"
        class="flex h-16 items-center gap-3 border-b border-border-default px-4 last:border-b-0"
        data-review-link
      >
        <KAvatar :initials="review.initials" size="sm" />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-body font-medium text-text-primary">{{ review.studentName }}</span>
          <span class="text-tiny">{{ review.assignmentTitle }}, {{ review.className }}</span>
        </div>
        <KChip :tone="review.tone">{{ review.statusLabel }}</KChip>
        <span class="w-16 text-right text-body font-medium text-text-primary">
          {{ review.points }} / {{ review.maxPoints }}
        </span>
        <span class="w-[72px] text-right text-tiny">{{ review.timeLabel }}</span>
        <ChevronRight :size="16" :stroke-width="2" class="text-text-tertiary" aria-hidden="true" />
      </NuxtLink>
    </div>

    <div class="flex flex-col gap-3 lg:hidden" data-review-mobile>
      <NuxtLink
        v-for="review in reviews"
        :key="review.id"
        :to="review.to ?? reviewPath"
        class="flex items-center gap-3 rounded-lg border border-border-default bg-surface-primary p-3.5"
        data-review-link
      >
        <KAvatar :initials="review.initials" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-body font-medium text-text-primary">{{ review.studentName }}</p>
          <p class="truncate text-tiny">
            {{ review.assignmentTitle }} · {{ review.className }} · {{ review.timeLabel }}
          </p>
        </div>
        <span class="shrink-0 text-[15px] font-semibold text-text-primary">
          {{ review.points }} / {{ review.maxPoints }}
        </span>
      </NuxtLink>
    </div>
  </div>
</template>
