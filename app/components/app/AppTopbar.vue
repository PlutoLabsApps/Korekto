<script setup lang="ts">
import { ArrowLeft, Bell, ChevronLeft, ChevronRight, Search } from '@lucide/vue'
import { studentUser } from '../../fixtures/student'
import { teacherUser } from '../../fixtures/teacher'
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
  }>(),
  {
    subtitle: undefined,
    backTo: undefined,
    backLabel: 'Zpět',
    notification: false,
    variant: 'default',
    pageLabel: undefined,
  },
)

const emit = defineEmits<{
  previous: []
  next: []
}>()

const user = computed(() => (props.role === 'teacher' ? teacherUser : studentUser))
const showSearch = computed(
  () => props.variant === 'default' && props.role === 'teacher' && props.title === 'Přehled',
)
</script>

<template>
  <header
    class="hidden h-[60px] shrink-0 items-center gap-3 border-b border-border-default bg-surface-primary px-6 lg:flex"
    data-app-topbar
  >
    <KIconButton v-if="backTo && variant === 'class'" :to="backTo" :label="backLabel" outline>
      <ChevronLeft :size="18" :stroke-width="2" aria-hidden="true" />
    </KIconButton>
    <KButton
      v-else-if="backTo"
      :to="backTo"
      kind="ghost"
      size="sm"
      :aria-label="backLabel"
      class="-ml-3"
    >
      <template #leading>
        <ArrowLeft :size="16" :stroke-width="2" aria-hidden="true" />
      </template>
      {{ backLabel }}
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
      <KChip tone="warning">AI návrh</KChip>
      <div v-if="pageLabel" class="flex items-center gap-1">
        <KIconButton label="Předchozí práce" size="sm" @click="emit('previous')">
          <ChevronLeft :size="16" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
        <span class="w-12 text-center text-small text-text-secondary">{{ pageLabel }}</span>
        <KIconButton label="Další práce" size="sm" @click="emit('next')">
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
        <span class="text-small">Hledat</span>
      </div>
      <span class="relative">
        <KIconButton label="Upozornění">
          <Bell :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
        <span
          v-if="notification"
          class="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-status-danger"
          data-notification-dot
          aria-hidden="true"
        />
      </span>
      <KAvatar :initials="user.initials" />
    </template>
  </header>
</template>
