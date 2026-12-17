<script setup lang="ts">
import { Check, Pencil, RotateCcw, Sparkles, TriangleAlert } from '@lucide/vue'
import type { ReviewFixture } from '../../types/korekto'
import KButton from '../ui/KButton.vue'
import KIconButton from '../ui/KIconButton.vue'

defineProps<{
  review: ReviewFixture
}>()

const { t } = useI18n()

const assignmentPath = '/teacher/assignments/pythagorova-veta'
</script>

<template>
  <aside
    :aria-label="t('teacher.aiSuggestion')"
    class="mt-3 flex w-full flex-col gap-3 bg-transparent lg:mt-0 lg:h-full lg:w-[400px] lg:shrink-0 lg:gap-4 lg:overflow-y-auto lg:border-l lg:border-border-default lg:bg-surface-primary lg:p-5"
    data-review-panel
  >
    <div
      class="hidden items-start gap-2.5 rounded-md bg-surface-tertiary p-3 lg:flex"
      data-ai-notice
    >
      <Sparkles
        :size="16"
        :stroke-width="2"
        class="mt-0.5 shrink-0 text-text-secondary"
        aria-hidden="true"
      />
      <p class="text-small text-text-secondary">
        {{ t('teacher.aiNotice') }}
      </p>
    </div>

    <section
      class="relative mx-4 flex items-center gap-3 rounded-lg border border-border-default bg-surface-primary p-3.5 lg:mx-0 lg:flex-col lg:items-stretch lg:gap-2.5 lg:p-4"
      aria-labelledby="suggested-points-title"
    >
      <div class="flex min-w-0 flex-1 flex-col gap-1 lg:gap-2.5">
        <h2 id="suggested-points-title" class="text-label text-text-primary">
          {{ t('teacher.suggestedPoints') }}
        </h2>
        <p class="text-text-secondary">
          <strong class="text-[26px] font-semibold text-text-primary lg:text-[32px]">
            {{ review.points }}
          </strong>
          <span class="ml-1 text-small">
            {{ t('teacher.scoreMax', { max: review.maxPoints }) }}
          </span>
        </p>
        <p class="hidden text-tiny lg:block" data-desktop-evaluation>
          {{ t('teacher.evaluatedDesktop', { date: review.evaluatedAt, model: review.model }) }}
        </p>
        <p class="text-tiny lg:hidden" data-mobile-evaluation>
          {{ t('teacher.evaluatedMobile', { date: review.evaluatedAt, model: review.model }) }}
        </p>
      </div>
      <KIconButton
        :label="t('teacher.editSuggestedPoints')"
        size="sm"
        class="absolute top-1/2 right-3.5 -translate-y-1/2 lg:top-4 lg:right-4 lg:translate-y-0"
      >
        <Pencil :size="16" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
    </section>

    <section
      class="mx-4 flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5 lg:mx-0 lg:p-4"
      aria-labelledby="student-feedback-title"
    >
      <header class="flex items-center gap-2">
        <h2 id="student-feedback-title" class="flex-1 text-label text-text-primary">
          {{ t('teacher.feedbackForStudent') }}
        </h2>
        <KButton kind="ghost" size="sm">{{ t('teacher.edit') }}</KButton>
      </header>
      <div class="rounded-md bg-surface-secondary p-3">
        <p class="hidden text-body text-text-primary lg:block" data-desktop-feedback>
          {{ review.feedback }}
        </p>
        <p class="text-[13px]/[19px] text-text-primary lg:hidden" data-mobile-feedback>
          {{ review.mobileFeedback }}
        </p>
      </div>
    </section>

    <section
      class="mx-4 flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5 lg:mx-0 lg:p-4"
      aria-labelledby="uncertainties-title"
    >
      <header class="flex items-center gap-2">
        <TriangleAlert
          :size="16"
          :stroke-width="2"
          class="text-status-warning"
          aria-hidden="true"
        />
        <h2 id="uncertainties-title" class="text-label text-text-primary">
          {{ t('teacher.uncertainAreas') }}
        </h2>
        <span class="text-tiny">{{ review.uncertainties.length }}</span>
      </header>
      <div
        v-for="uncertainty in review.uncertainties"
        :key="uncertainty.title"
        class="flex flex-col gap-0.5 rounded-[10px] bg-status-warning-bg p-2 lg:p-2.5"
        data-uncertainty
      >
        <h3 class="text-small font-medium text-status-warning">{{ uncertainty.title }}</h3>
        <p class="text-tiny text-text-secondary">{{ uncertainty.description }}</p>
      </div>
    </section>

    <div
      class="sticky bottom-0 flex flex-col gap-2.5 border-t border-border-default bg-surface-primary px-4 pt-3 pb-2.5 lg:static lg:mt-auto lg:px-0 lg:pt-4 lg:pb-0"
      data-review-actions
    >
      <KButton :to="assignmentPath" block class="hidden lg:inline-flex" data-desktop-approve>
        <template #leading>
          <Check :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('teacher.approvePublish') }}
      </KButton>
      <KButton to="/teacher" size="lg" block class="lg:hidden" data-mobile-approve>
        <template #leading>
          <Check :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('teacher.approvePublish') }}
      </KButton>
      <div class="flex items-center gap-2.5 lg:justify-between">
        <KButton kind="ghost" class="flex-1 lg:flex-none">{{ t('teacher.reject') }}</KButton>
        <KButton kind="secondary" class="flex-1 lg:flex-none">
          <template #leading>
            <RotateCcw :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('teacher.reEvaluate') }}
        </KButton>
      </div>
    </div>
  </aside>
</template>
