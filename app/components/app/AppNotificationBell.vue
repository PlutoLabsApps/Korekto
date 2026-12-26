<script setup lang="ts">
import { Bell } from '@lucide/vue'

withDefaults(defineProps<{ variant?: 'topbar' | 'bottomnav' }>(), {
  variant: 'topbar',
})

const { t, locale } = useI18n()
const { loggedIn } = useUserSession()

interface NotificationItem {
  id: string
  type: string
  entityId: string
  payload: Record<string, unknown>
  createdAt: string
}

const open = ref(false)
const items = ref<NotificationItem[]>([])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseItems(payload: unknown): NotificationItem[] {
  if (!isRecord(payload) || !Array.isArray(payload.items)) return []
  const parsed: NotificationItem[] = []
  for (const raw of payload.items) {
    if (
      isRecord(raw) &&
      typeof raw.id === 'string' &&
      typeof raw.type === 'string' &&
      typeof raw.entityId === 'string' &&
      typeof raw.createdAt === 'string' &&
      raw.readAt == null
    ) {
      parsed.push({
        id: raw.id,
        type: raw.type,
        entityId: raw.entityId,
        payload: isRecord(raw.payload) ? raw.payload : {},
        createdAt: raw.createdAt,
      })
    }
  }
  return parsed
}

async function loadNotifications(): Promise<void> {
  if (!loggedIn.value) return
  try {
    const headers = useRequestHeaders(['cookie'])
    const payload = await $fetch<unknown>('/api/notifications', {
      headers,
      query: { unreadOnly: 'true', limit: 20 },
    })
    items.value = parseItems(payload)
  } catch {
    // Keep the previous (empty) state on fetch failure.
  }
}

function notificationLabel(item: NotificationItem): string {
  if (item.type === 'result_published') return t('notifications.resultPublished')
  if (item.type === 'appeal_resolved') return t('notifications.appealResolved')
  if (item.type === 'appeal_filed') return t('notifications.appealFiled')
  return t('notifications.title')
}

function notificationDate(item: NotificationItem): string {
  const date = new Date(item.createdAt)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function destinationFor(item: NotificationItem): string | null {
  if (item.type === 'result_published') return `/student/results/${item.entityId}`
  if (item.type === 'appeal_resolved') {
    return typeof item.payload.submissionId === 'string'
      ? `/student/results/${item.payload.submissionId}`
      : '/student'
  }
  if (item.type === 'appeal_filed') return '/teacher/appeals'
  return null
}

async function markRead(item: NotificationItem): Promise<void> {
  try {
    const headers = useRequestHeaders(['cookie'])
    await $fetch(`/api/notifications/${item.id}/read`, {
      method: 'POST',
      headers,
    })
  } catch {
    // Local removal below still reflects the user's intent to open it.
  }
  items.value = items.value.filter((entry) => entry.id !== item.id)
}

async function openItem(item: NotificationItem): Promise<void> {
  const destination = destinationFor(item)
  await markRead(item)
  open.value = false
  if (destination) {
    await navigateTo(destination)
  }
}

async function markAllRead(): Promise<void> {
  try {
    const headers = useRequestHeaders(['cookie'])
    await $fetch('/api/notifications/read-all', {
      method: 'POST',
      headers,
    })
  } catch {
    // Fall through to clearing the local list.
  }
  items.value = []
  open.value = false
}

function onToggle(): void {
  open.value = !open.value
  if (open.value) {
    void loadNotifications()
  }
}

function onDocumentClick(event: MouseEvent): void {
  if (open.value && !(event.target as Element).closest?.('[data-notification-bell]')) {
    open.value = false
  }
}

onMounted(() => {
  void loadNotifications()
  document.addEventListener('click', onDocumentClick)
})
onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
})
</script>

<template>
  <div class="relative" data-notification-bell>
    <button
      type="button"
      :aria-label="t('a11y.notifications')"
      :aria-expanded="open"
      aria-haspopup="true"
      :data-notification-bell-trigger="variant"
      class="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-transparent text-icon-default"
      :class="
        variant === 'topbar'
          ? 'size-9 [&_svg]:size-4.5 [&_svg]:shrink-0'
          : 'relative flex h-full flex-1 flex-col items-center justify-center gap-0.5 text-[#8e8e93]'
      "
      @click="onToggle"
    >
      <Bell :size="variant === 'topbar' ? 18 : 25" :stroke-width="2" aria-hidden="true" />
      <span v-if="variant === 'bottomnav'" class="text-[10px]/3 font-medium">{{
        t('nav.app.notifications')
      }}</span>
      <span
        v-if="items.length > 0"
        class="absolute flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff3b30] px-1 text-[13px]/4 font-medium text-white"
        :class="variant === 'topbar' ? 'top-0 right-0' : 'top-0 left-[calc(50%+6px)]'"
        data-notification-badge
      >
        {{ items.length }}
      </span>
    </button>
    <div
      v-if="open"
      :class="
        variant === 'topbar'
          ? 'absolute top-full right-0 z-50 mt-2 w-[360px] max-w-[calc(100vw-2rem)]'
          : 'absolute bottom-full left-1/2 z-50 mb-2 w-[360px] max-w-[calc(100vw-2rem)] -translate-x-1/2'
      "
      class="overflow-hidden rounded-2xl border border-border-default bg-surface-primary shadow-lg"
      data-notification-panel
    >
      <div class="flex items-center justify-between gap-3 border-b border-border-default px-4 py-3">
        <h2 class="text-base font-semibold text-text-primary">{{ t('notifications.title') }}</h2>
        <button
          v-if="items.length > 0"
          type="button"
          class="text-small font-medium text-text-secondary hover:text-text-primary"
          data-notification-mark-all-read
          @click="markAllRead"
        >
          {{ t('notifications.markAllRead') }}
        </button>
      </div>
      <p
        v-if="items.length === 0"
        class="px-4 py-4 text-small text-text-secondary"
        data-notification-empty
      >
        {{ t('notifications.empty') }}
      </p>
      <ul v-else class="max-h-96 overflow-y-auto">
        <li
          v-for="item in items"
          :key="item.id"
          class="border-b border-border-default last:border-b-0"
        >
          <button
            type="button"
            class="flex w-full flex-col items-start gap-1 px-4 py-3 text-left hover:bg-surface-secondary"
            data-notification-item
            @click="openItem(item)"
          >
            <span class="text-small font-medium text-text-primary">
              {{ notificationLabel(item) }}
            </span>
            <span class="text-tiny text-text-tertiary">{{ notificationDate(item) }}</span>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
