<script setup lang="ts">
import { AVATAR_MIME_TYPES, MAX_AVATAR_FILE_SIZE_BYTES } from '#shared/utils/profile'
import KAvatar from '../ui/KAvatar.vue'
import KButton from '../ui/KButton.vue'

const props = defineProps<{
  avatarUrl: string | null
  name: string
}>()

const emit = defineEmits<{
  upload: [file: File]
  invalid: [messageKey: string]
  remove: []
}>()

const { t } = useI18n()

const pendingFile = ref<File | null>(null)
const previewUrl = ref<string | null>(null)
const dragActive = ref(false)
const avatarFailed = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const initials = computed(() => {
  const name = props.name.trim()
  if (!name) return ''
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
})

const hasAvatar = computed(() => Boolean(props.avatarUrl))
const showAvatar = computed(() => Boolean(props.avatarUrl) && !avatarFailed.value)
const hasPending = computed(() => pendingFile.value !== null)

function clearPending() {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = null
  }
  pendingFile.value = null
  dragActive.value = false
  if (fileInput.value) fileInput.value.value = ''
}

function handleFile(file: File | undefined) {
  if (!file) return
  if (file.size === 0) {
    emit('invalid', 'validation.avatarFileSize')
    return
  }
  if (file.size > MAX_AVATAR_FILE_SIZE_BYTES) {
    emit('invalid', 'errors.fileTooLarge')
    return
  }
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
    emit('invalid', 'validation.avatarFileType')
    return
  }
  clearPending()
  pendingFile.value = file
  previewUrl.value = URL.createObjectURL(file)
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  handleFile(input.files?.[0])
  input.value = ''
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  dragActive.value = false
  handleFile(event.dataTransfer?.files?.[0])
}

function onDragEnter(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files')) dragActive.value = true
}

function confirmUpload() {
  if (!pendingFile.value) return
  const file = pendingFile.value
  clearPending()
  emit('upload', file)
}

function openFilePicker() {
  fileInput.value?.click()
}

onBeforeUnmount(clearPending)

watch(
  () => props.avatarUrl,
  (next, prev) => {
    if (next && next !== prev) {
      clearPending()
      avatarFailed.value = false
    }
  },
)
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="hasPending" class="flex flex-col gap-3">
      <div class="flex items-center gap-4">
        <img
          :src="previewUrl ?? ''"
          :alt="t('profile.avatarPreviewAlt')"
          class="size-16 shrink-0 rounded-full object-cover"
          data-profile-avatar-preview
        />
        <p class="text-small text-text-secondary">{{ t('profile.avatarPreviewWarning') }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <KButton data-profile-avatar-confirm @click="confirmUpload">
          {{ t('profile.avatarConfirm') }}
        </KButton>
        <KButton kind="secondary" size="sm" data-profile-avatar-cancel @click="clearPending">
          {{ t('common.cancel') }}
        </KButton>
      </div>
    </div>

    <div
      v-else
      class="flex flex-col gap-3 rounded-lg"
      :class="dragActive && 'border-2 border-text-primary bg-surface-tertiary'"
      @dragenter.prevent="onDragEnter"
      @dragover.prevent="dragActive = true"
      @dragleave.prevent="dragActive = false"
      @drop="onDrop"
    >
      <div class="flex items-center gap-4">
        <img
          v-if="showAvatar"
          :src="props.avatarUrl ?? ''"
          :alt="t('profile.avatarTitle')"
          class="size-16 shrink-0 rounded-full object-cover"
          data-profile-avatar-image
          @error="avatarFailed = true"
        />
        <KAvatar v-else :initials="initials" />
        <div class="flex flex-col items-start gap-1">
          <KButton
            kind="secondary"
            size="sm"
            data-profile-avatar-upload-button
            @click="openFilePicker"
          >
            {{ hasAvatar ? t('profile.avatarChange') : t('profile.avatarUpload') }}
          </KButton>
          <p class="text-tiny text-text-tertiary">{{ t('profile.avatarDrop') }}</p>
        </div>
        <input
          ref="fileInput"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          class="sr-only"
          data-profile-avatar-upload
          :aria-label="hasAvatar ? t('profile.avatarChange') : t('profile.avatarUpload')"
          @change="onFileChange"
        />
      </div>
    </div>

    <div v-if="hasAvatar" class="flex justify-end">
      <KButton kind="secondary" size="sm" data-profile-avatar-remove @click="emit('remove')">
        {{ t('profile.avatarRemove') }}
      </KButton>
    </div>
  </div>
</template>
