<script setup lang="ts">
import { ChevronLeft } from '@lucide/vue'
import KIconButton from '../ui/KIconButton.vue'

const props = withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    backTo: string
    backLabel?: string
    variant?: 'review' | 'class' | 'student'
  }>(),
  { backLabel: undefined, subtitle: undefined, variant: 'student' },
)

const { t } = useI18n()
const backText = computed(() => props.backLabel ?? t('nav.back'))
</script>

<template>
  <header
    class="flex items-center gap-3 border-b border-border-default bg-surface-primary px-3 py-1 lg:hidden"
    :class="variant === 'student' ? 'h-[52px]' : 'h-[48px]'"
    data-mobile-nav
  >
    <KIconButton :to="backTo" :label="backText" outline>
      <ChevronLeft :size="18" :stroke-width="2" aria-hidden="true" />
    </KIconButton>
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="text-base font-semibold text-text-primary">{{ title }}</span>
      <span v-if="subtitle" class="text-tiny" data-mobile-subtitle>{{ subtitle }}</span>
    </div>
    <span class="size-9 shrink-0" aria-hidden="true" />
  </header>
</template>
