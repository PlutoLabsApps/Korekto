<script setup lang="ts">
import { ArrowLeft, Bell, ChevronLeft, ChevronRight, Search } from '@lucide/vue'
import type { UserRole } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KIconButton from '../ui/KIconButton.vue'

const props = withDefaults(
  defineProps<{
    role: UserRole
    title: string
    subtitle?: string
    backTo?: string
    backLabel?: string
    notification?: boolean
    variant?: 'default' | 'review' | 'class'
    pageLabel?: string
    search?: boolean
  }>(),
  {
    subtitle: undefined,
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
const { user } = useUserSession()

const { data: ownProfile, refresh: refreshOwnProfile } = useFetch<{
  user: { avatarUrl: string | null }
}>('/api/profile', {
  key: 'current-user-profile',
  server: false,
  immediate: true,
})
const failedAvatarUrls = ref<Set<string>>(new Set())
const ownAvatarUrl = computed(() => {
  const url = ownProfile.value?.user.avatarUrl ?? null
  return url && !failedAvatarUrls.value.has(url) ? url : null
})

async function onAvatarError() {
  const url = ownProfile.value?.user.avatarUrl
  if (url) {
    failedAvatarUrls.value = new Set([...failedAvatarUrls.value, url])
  }
  try {
    await refreshOwnProfile()
  } catch {
    // Keep the initials fallback while the fresh signed URL is unavailable.
  }
}

const initials = computed(() => {
  const name = user.value?.name.trim()
  if (!name) return ''
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
})
const showSearch = computed(() => props.search)
const backText = computed(() => props.backLabel ?? t('nav.back'))
</script>

<template>
  <header
    class="hidden h-[60px] shrink-0 items-center gap-3 border-b border-border-default bg-surface-primary px-6 lg:flex"
    data-app-topbar
  >
    <KIconButton v-if="backTo && variant === 'class'" :to="backTo" :label="backText" outline>
      <ChevronLeft :size="18" :stroke-width="2" aria-hidden="true" />
    </KIconButton>
    <KButton
      v-else-if="backTo"
      :to="backTo"
      kind="ghost"
      size="sm"
      :aria-label="backText"
      class="-ml-3"
    >
      <template #leading>
        <ArrowLeft :size="16" :stroke-width="2" aria-hidden="true" />
      </template>
      {{ backText }}
    </KButton>
    <div class="flex min-w-0 flex-col gap-0.5">
      <span
        class="min-w-0 font-semibold text-text-primary"
        :class="variant === 'review' ? 'text-[15px]' : 'text-h2'"
        >{{ title }}</span
      >
      <span v-if="subtitle" class="text-tiny" data-app-topbar-subtitle>{{ subtitle }}</span>
    </div>
    <div class="flex-1" />
    <template v-if="variant === 'review'">
      <KChip tone="warning">{{ t('review.aiDraft') }}</KChip>
      <div v-if="pageLabel" class="flex items-center gap-1">
        <KIconButton :label="t('review.previousWork')" size="sm" @click="emit('previous')">
          <ChevronLeft :size="16" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
        <span class="w-12 text-center text-small text-text-secondary">{{ pageLabel }}</span>
        <KIconButton :label="t('review.nextWork')" size="sm" @click="emit('next')">
          <ChevronRight :size="16" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </div>
    </template>
    <template v-else>
      <div
        v-if="showSearch"
        class="flex h-9 w-[260px] items-center gap-2 rounded-full bg-surface-tertiary px-3.5 text-text-tertiary"
      >
        <Search :size="16" :stroke-width="2" aria-hidden="true" />
        <span class="text-small">{{ t('a11y.search') }}</span>
      </div>
      <span class="relative">
        <KIconButton :label="t('a11y.notifications')">
          <Bell :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
        <span
          v-if="notification"
          class="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-status-danger"
          data-notification-dot
          aria-hidden="true"
        />
      </span>
      <img
        v-if="ownAvatarUrl"
        :src="ownAvatarUrl"
        :alt="user?.name ?? ''"
        class="size-8 shrink-0 rounded-full object-cover"
        data-app-topbar-avatar
        @error="onAvatarError"
      />
      <KAvatar v-else :initials="initials" />
    </template>
  </header>
</template>
