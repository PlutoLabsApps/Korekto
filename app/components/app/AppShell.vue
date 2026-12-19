<script setup lang="ts">
import type { UserRole } from '../../types/korekto'
import AppBottomNav from './AppBottomNav.vue'
import AppMobileNav from './AppMobileNav.vue'
import AppSidebar from './AppSidebar.vue'
import AppSkipLink from './AppSkipLink.vue'
import AppTopbar from './AppTopbar.vue'

const props = withDefaults(
  defineProps<{
    role: UserRole
    title: string
    subtitle?: string
    mobileTitle?: string
    mobileSubtitle?: string
    backTo?: string
    backLabel?: string
    notification?: boolean
    variant?: 'default' | 'review' | 'class'
    pageLabel?: string
    search?: boolean
  }>(),
  {
    subtitle: undefined,
    mobileTitle: undefined,
    mobileSubtitle: undefined,
    backTo: undefined,
    backLabel: undefined,
    notification: false,
    variant: 'default',
    pageLabel: undefined,
    search: false,
  },
)

const emit = defineEmits<{
  previous: []
  next: []
}>()

const { t } = useI18n()
const backText = computed(() => props.backLabel ?? t('nav.back'))

const mobileVariant = computed(() =>
  props.variant === 'review' || props.variant === 'class' ? props.variant : 'student',
)
</script>

<template>
  <div class="flex min-h-dvh bg-surface-primary text-text-primary">
    <AppSkipLink />
    <AppSidebar :role="role" />
    <div class="flex min-w-0 flex-1 flex-col bg-surface-primary max-lg:bg-surface-secondary">
      <AppTopbar
        :role="role"
        :title="title"
        :subtitle="subtitle"
        :back-to="backTo"
        :back-label="backText"
        :notification="notification"
        :variant="variant"
        :page-label="pageLabel"
        :search="search"
        @previous="emit('previous')"
        @next="emit('next')"
      />
      <AppMobileNav
        v-if="backTo"
        :title="mobileTitle ?? title"
        :subtitle="mobileSubtitle ?? subtitle"
        :back-to="backTo"
        :back-label="backText"
        :variant="mobileVariant"
      />
      <main
        id="main-content"
        tabindex="-1"
        class="flex min-w-0 flex-1 flex-col scroll-pb-24"
        :class="!backTo && 'pb-[calc(49px+1rem+env(safe-area-inset-bottom))] lg:pb-0'"
      >
        <slot />
      </main>
      <AppBottomNav v-if="!backTo" :role="role" :notification="notification" />
    </div>
  </div>
</template>
