<script setup lang="ts">
import {
  ClipboardList,
  CloudUpload,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  SlidersHorizontal,
  Users,
} from '@lucide/vue'
import { NuxtLink } from '#components'
import {
  navigationByRole,
  type NavigationIcon,
  type NavigationItem,
  type UserRole,
} from '../../types/korekto'
import LanguageSwitcher from '../LanguageSwitcher.vue'
import KAvatar from '../ui/KAvatar.vue'
import KLogo from '../ui/KLogo.vue'

const props = defineProps<{
  role: UserRole
}>()

const { t } = useI18n()
const { user, clear } = useUserSession()
const route = useRoute()
const items = computed(() => navigationByRole[props.role])
const icons = {
  dashboard: LayoutDashboard,
  assignments: ClipboardList,
  classes: Users,
  objections: MessageSquare,
  settings: SlidersHorizontal,
  upload: CloudUpload,
} satisfies Partial<Record<NavigationIcon, unknown>>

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

const loggingOut = ref(false)
const logoutFailed = ref(false)

async function logout() {
  loggingOut.value = true
  logoutFailed.value = false
  try {
    await clear()
  } catch {
    logoutFailed.value = true
    return
  } finally {
    loggingOut.value = false
  }
  await navigateTo('/')
}

function isActive(item: NavigationItem) {
  if (!item.to) return false
  if (item.to === '/teacher') return route.path === item.to
  if (item.to === '/student') {
    return route.path === item.to || route.path.startsWith('/student/results/')
  }
  return route.path === item.to || route.path.startsWith(`${item.to}/`)
}

function itemClasses(item: NavigationItem) {
  return [
    'flex h-9 w-full items-center gap-2.5 rounded-sm px-2.5 text-left text-body text-text-primary',
    isActive(item) ? 'bg-[#ececec] font-medium' : 'bg-transparent',
    !item.to && 'cursor-not-allowed',
  ]
}
</script>

<template>
  <aside
    class="hidden h-dvh w-[260px] shrink-0 flex-col gap-2 border-r border-border-default bg-surface-secondary p-3 lg:sticky lg:top-0 lg:flex"
    data-app-sidebar
  >
    <div class="flex h-9 items-center px-2.5">
      <KLogo
        class="[&>span:first-child]:size-6 [&>span:first-child]:rounded-[6px] [&_svg]:size-3.5 [&>span:last-child]:text-base"
      />
    </div>
    <nav :aria-label="t('a11y.mainNav')" class="flex flex-col gap-0.5">
      <component
        :is="item.to ? NuxtLink : 'button'"
        v-for="item in items"
        :key="item.labelKey"
        :to="item.to"
        :type="item.to ? undefined : 'button'"
        :disabled="item.to ? undefined : true"
        :aria-current="isActive(item) ? 'page' : undefined"
        :class="itemClasses(item)"
      >
        <component
          :is="icons[item.icon as keyof typeof icons]"
          :size="18"
          :stroke-width="2"
          aria-hidden="true"
        />
        <span>{{ t(item.labelKey) }}</span>
      </component>
    </nav>
    <div class="flex-1" />
    <div class="flex flex-col gap-1.5 border-t border-border-default px-2.5 pt-2 pb-1">
      <div class="flex h-12 items-center gap-2.5">
        <NuxtLink
          to="/profile"
          class="flex min-w-0 flex-1 items-center gap-2.5 rounded-sm transition-colors hover:bg-surface-tertiary"
        >
          <img
            v-if="ownAvatarUrl"
            :src="ownAvatarUrl"
            :alt="user?.name ?? ''"
            class="size-8 shrink-0 rounded-full object-cover"
            data-app-sidebar-avatar
            @error="onAvatarError"
          />
          <KAvatar v-else :initials="initials" />
          <div class="flex min-w-0 flex-1 flex-col">
            <template v-if="user">
              <span class="text-label text-text-primary">{{ user.name }}</span>
              <span class="text-tiny">{{ t(`roles.${user.role}`) }}</span>
            </template>
          </div>
        </NuxtLink>
        <button
          type="button"
          data-logout
          class="shrink-0 rounded-sm p-1 text-text-tertiary transition-colors hover:text-text-primary disabled:opacity-60"
          :aria-label="t('nav.logout')"
          :disabled="loggingOut"
          @click="logout"
        >
          <LogOut :size="16" :stroke-width="2" aria-hidden="true" />
        </button>
      </div>
      <p v-if="logoutFailed" role="alert" class="text-tiny text-status-danger">
        {{ t('errors.logoutFailed') }}
      </p>
      <LanguageSwitcher />
    </div>
  </aside>
</template>
