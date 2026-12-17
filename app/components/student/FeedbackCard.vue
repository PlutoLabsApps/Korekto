<script setup lang="ts">
import { CheckCircle2 } from '@lucide/vue'

defineProps<{
  feedback: string
  mobileFeedback: string
  verifiedBy: string
}>()

const { t } = useI18n()
</script>

<template>
  <article
    class="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-3.5 lg:p-4"
  >
    <h2 class="text-label">{{ t('student.teacherFeedback') }}</h2>
    <p data-feedback="desktop" class="hidden text-body lg:block">{{ feedback }}</p>
    <div class="rounded-md bg-surface-secondary p-3 lg:hidden">
      <p data-feedback="mobile" class="text-[13px] leading-[19px] text-text-primary">
        {{ mobileFeedback }}
      </p>
    </div>
    <div class="hidden border-t border-border-default pt-2.5 lg:block">
      <p class="flex items-center gap-2 text-tiny text-text-secondary">
        <CheckCircle2
          :size="16"
          :stroke-width="2"
          class="shrink-0 text-status-success"
          aria-hidden="true"
        />
        {{ t('student.verifiedBy', { name: verifiedBy }) }}
      </p>
    </div>
  </article>
</template>
