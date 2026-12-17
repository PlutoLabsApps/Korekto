<script setup lang="ts">
import { FileText, Maximize2, Minus, Plus } from '@lucide/vue'
import homework from '~/assets/img/homework.png'
import KIconButton from '../ui/KIconButton.vue'

const props = withDefaults(
  defineProps<{
    fileName?: string
    alt?: string
    variant?: 'review' | 'student'
  }>(),
  { fileName: 'prochazkova_test.jpg', alt: undefined, variant: 'review' },
)

const { t } = useI18n()
const altText = computed(() => props.alt ?? t('a11y.scannedWork'))

const mobileHeight = computed(() => (props.variant === 'review' ? 'h-[148px]' : 'h-[120px]'))
const mobileImageSize = computed(() =>
  props.variant === 'review' ? 'h-[148px] w-[139px]' : 'h-[120px] w-[108px]',
)
</script>

<template>
  <section
    :aria-label="t('a11y.previewWork')"
    class="relative shrink-0 overflow-hidden rounded-lg bg-surface-tertiary lg:h-auto lg:min-h-0 lg:flex-1 lg:rounded-none"
    :class="mobileHeight"
  >
    <img
      :src="homework"
      :alt="altText"
      width="816"
      height="1056"
      loading="lazy"
      class="mx-auto mt-3 block rounded-[4px] object-cover shadow-[0_6px_18px_#00000026] lg:mt-8 lg:h-auto lg:w-[min(694px,calc(100%-5rem))] lg:shadow-[0_8px_24px_#00000026]"
      :class="mobileImageSize"
    />
    <div
      class="absolute top-4 left-4 hidden h-8 items-center gap-2 rounded-full border border-border-default bg-surface-primary px-3 lg:top-8 lg:left-8 lg:flex"
      data-file-name
    >
      <FileText :size="14" :stroke-width="2" class="text-text-secondary" aria-hidden="true" />
      <span class="text-small text-text-secondary">{{ fileName }}</span>
    </div>
    <div
      class="absolute bottom-4 left-1/2 hidden h-11 -translate-x-1/2 items-center gap-0.5 rounded-full border border-border-default bg-surface-primary p-1.5 shadow-[0_4px_12px_#0000001a] lg:flex"
    >
      <KIconButton :label="t('a11y.zoomOut')" size="sm">
        <Minus :size="16" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
      <span class="w-12 text-center text-small text-text-secondary">1 / 2</span>
      <KIconButton :label="t('a11y.zoomIn')" size="sm">
        <Plus :size="16" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
      <KIconButton :label="t('a11y.zoomFull')" size="sm">
        <Maximize2 :size="16" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
    </div>
  </section>
</template>
