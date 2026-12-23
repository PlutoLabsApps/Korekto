<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { NuxtLink } from '#components'
import type { PendingReviewItem } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KChip from '../ui/KChip.vue'

defineProps<{
  reviews: PendingReviewItem[]
}>()

const { t, locale } = useI18n()

function initialsFor(name: string | null): string | null {
  if (!name) return null
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function formatSubmittedAt(value: string): string {
  return new Date(value).toLocaleString(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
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
        :to="review.to"
        class="flex h-16 items-center gap-3 border-b border-border-default px-4 last:border-b-0"
        data-review-link
      >
        <KAvatar
          v-if="initialsFor(review.studentName)"
          :initials="initialsFor(review.studentName)!"
          size="sm"
        />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-body font-medium text-text-primary">
            {{ review.studentName ?? t('teacher.submissions.assignNone') }}
          </span>
          <span class="text-tiny">{{ review.assignmentTitle }}, {{ review.className }}</span>
        </div>
        <KChip tone="warning">{{ t('submissionStatus.needs_review') }}</KChip>
        <span class="w-[72px] shrink-0 text-right text-tiny">{{
          formatSubmittedAt(review.createdAt)
        }}</span>
        <ChevronRight :size="16" :stroke-width="2" class="text-text-tertiary" aria-hidden="true" />
      </NuxtLink>
    </div>

    <div class="flex flex-col gap-3 lg:hidden" data-review-mobile>
      <NuxtLink
        v-for="review in reviews"
        :key="review.id"
        :to="review.to"
        class="flex items-center gap-3 rounded-lg border border-border-default bg-surface-primary p-3.5"
        data-review-link
      >
        <KAvatar
          v-if="initialsFor(review.studentName)"
          :initials="initialsFor(review.studentName)!"
        />
        <div class="min-w-0 flex-1">
          <p class="truncate text-body font-medium text-text-primary">
            {{ review.studentName ?? t('teacher.submissions.assignNone') }}
          </p>
          <p class="truncate text-tiny">
            {{ review.assignmentTitle }} · {{ review.className }} ·
            {{ formatSubmittedAt(review.createdAt) }}
          </p>
        </div>
      </NuxtLink>
    </div>
  </div>
</template>
