<script setup lang="ts">
import { Bell, House, Search, UserRound } from '@lucide/vue'
import { NuxtLink } from '#components'
import type { NavigationItem, UserRole } from '../../types/korekto'

const props = withDefaults(
  defineProps<{
    role: UserRole
    notification?: boolean
  }>(),
  { notification: false },
)

const route = useRoute()
const items = computed<NavigationItem[]>(() => [
  { label: 'Přehled', icon: 'dashboard', to: props.role === 'teacher' ? '/teacher' : '/student' },
  { label: 'Hledat', icon: 'search' },
  { label: 'Upozornění', icon: 'notifications' },
  { label: 'Profil', icon: 'profile' },
])
const icons = {
  dashboard: House,
  search: Search,
  notifications: Bell,
  profile: UserRound,
}

function isActive(item: NavigationItem) {
  if (!item.to) return false
  if (item.to === '/student') {
    return route.path === item.to || route.path.startsWith('/student/results/')
  }
  if (item.to === '/teacher') {
    return route.path === item.to || route.path.startsWith('/teacher/classes')
  }
  return route.path === item.to
}
</script>

<template>
  <nav
    aria-label="Mobilní navigace"
    class="fixed inset-x-0 bottom-0 z-40 border-t border-[#3c3c434a] bg-[#f9f9f9e0] pb-[env(safe-area-inset-bottom)] backdrop-blur-[20px] lg:hidden"
    data-bottom-nav
  >
    <div class="flex h-[49px] items-center">
      <component
        :is="item.to ? NuxtLink : 'button'"
        v-for="item in items"
        :key="item.label"
        :to="item.to"
        :type="item.to ? undefined : 'button'"
        :disabled="item.to ? undefined : true"
        :aria-current="isActive(item) ? 'page' : undefined"
        class="relative flex h-full flex-1 flex-col items-center justify-center gap-0.5"
        :class="[
          isActive(item) ? 'text-text-primary' : 'text-[#8e8e93]',
          !item.to && 'cursor-not-allowed',
        ]"
      >
        <component
          :is="icons[item.icon as keyof typeof icons]"
          :size="25"
          :stroke-width="2"
          aria-hidden="true"
        />
        <span class="text-[10px]/3 font-medium">{{ item.label }}</span>
        <span
          v-if="item.icon === 'notifications' && notification"
          class="absolute top-0 left-[calc(50%+6px)] flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff3b30] px-1 text-[13px]/4 text-white"
          data-notification-badge
          >3</span
        >
      </component>
    </div>
  </nav>
</template>
