<script setup lang="ts">
import { PROFILE_MESSAGE_PARAMS } from '#shared/utils/profile'
import KAvatar from '../ui/KAvatar.vue'
import KButton from '../ui/KButton.vue'

const props = defineProps<{
  avatarUrl: string | null
  name: string
}>()

const emit = defineEmits<{
  upload: [file: File]
  remove: []
}>()

const { t } = useI18n()

const initials = computed(() => {
  const name = props.name.trim()
  if (!name) return ''
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
})

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) emit('upload', file)
  input.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-center gap-4">
      <img
        v-if="avatarUrl"
        :src="avatarUrl"
        :alt="t('profile.avatarTitle')"
        class="size-16 shrink-0 rounded-full object-cover"
        data-profile-avatar-image
      />
      <KAvatar v-else :initials="initials" />
      <p class="text-small text-text-secondary">
        {{ t('profile.avatarHint', PROFILE_MESSAGE_PARAMS) }}
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <label
        class="inline-flex h-9 cursor-pointer items-center justify-center rounded-md bg-surface-primary px-3 text-small font-medium text-text-primary ring-1 ring-border-strong hover:bg-surface-tertiary"
      >
        {{ t('profile.avatarUpload') }}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          class="sr-only"
          data-profile-avatar-upload
          :aria-label="t('profile.avatarUpload')"
          @change="onFileChange"
        />
      </label>
      <KButton
        v-if="avatarUrl"
        kind="secondary"
        size="sm"
        data-profile-avatar-remove
        @click="emit('remove')"
      >
        {{ t('profile.avatarRemove') }}
      </KButton>
    </div>
  </div>
</template>
