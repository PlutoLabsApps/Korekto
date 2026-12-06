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
import { studentUser } from '../../fixtures/student'
import { teacherUser } from '../../fixtures/teacher'
import {
  navigationByRole,
  type NavigationIcon,
  type NavigationItem,
  type UserRole,
} from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KLogo from '../ui/KLogo.vue'

const props = defineProps<{
  role: UserRole
}>()

const route = useRoute()
const items = computed(() => navigationByRole[props.role])
const user = computed(() => (props.role === 'teacher' ? teacherUser : studentUser))
const icons = {
  dashboard: LayoutDashboard,
  assignments: ClipboardList,
  classes: Users,
  objections: MessageSquare,
  settings: SlidersHorizontal,
  upload: CloudUpload,
} satisfies Partial<Record<NavigationIcon, unknown>>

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
    <nav aria-label="Hlavní navigace" class="flex flex-col gap-0.5">
      <component
        :is="item.to ? NuxtLink : 'button'"
        v-for="item in items"
        :key="item.label"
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
        <span>{{ item.label }}</span>
      </component>
    </nav>
    <div class="flex-1" />
    <div class="flex h-12 items-center gap-2.5 border-t border-border-default px-2.5">
      <KAvatar :initials="user.initials" />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="text-label text-text-primary">{{ user.name }}</span>
        <span class="text-tiny">{{ user.roleLabel }}</span>
      </div>
      <LogOut :size="16" :stroke-width="2" class="text-text-tertiary" aria-hidden="true" />
    </div>
  </aside>
</template>
