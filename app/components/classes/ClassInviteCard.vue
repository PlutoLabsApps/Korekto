<script setup lang="ts">
import { Copy, Link, RefreshCw } from '@lucide/vue'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KIconButton from '../ui/KIconButton.vue'
import KSwitch from '../ui/KSwitch.vue'

const props = defineProps<{
  classId: string
  code: string
  enabled: boolean
}>()

const emit = defineEmits<{
  changed: []
}>()

const { t } = useI18n()
const { fromFetchError } = useApiError()

const rotateOpen = ref(false)
const rotatePending = ref(false)
const rotateError = ref<string | null>(null)
const togglePending = ref(false)
const toggleError = ref<string | null>(null)

async function copyText(text: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard)
    await navigator.clipboard.writeText(text)
}

async function copyInviteLink() {
  if (typeof window === 'undefined') return
  await copyText(`${window.location.origin}/join?code=${encodeURIComponent(props.code)}`)
}

async function rotate() {
  rotatePending.value = true
  rotateError.value = null
  try {
    await $fetch<{ joinCode: string }>(
      `/api/classes/${props.classId}/invite-code/rotate`,
      { method: 'POST' },
    )
    rotateOpen.value = false
    emit('changed')
  } catch (error) {
    rotateError.value = fromFetchError(error).formError
  } finally {
    rotatePending.value = false
  }
}

async function toggleEnabled(enabled: boolean) {
  togglePending.value = true
  toggleError.value = null
  try {
    await $fetch(`/api/classes/${props.classId}`, {
      method: 'PATCH',
      body: { joinCodeEnabled: enabled },
    })
    emit('changed')
  } catch (error) {
    toggleError.value = fromFetchError(error).formError
  } finally {
    togglePending.value = false
  }
}
</script>

<template>
  <section
    data-invite-card
    class="flex flex-col gap-2.5 rounded-lg bg-surface-tertiary p-4 lg:p-5"
    :aria-label="t('classes.accessCode')"
  >
    <h2 class="text-label text-text-primary">{{ t('classes.accessCode') }}</h2>
    <div class="flex items-center gap-3">
      <strong
        data-invite-code
        class="min-w-0 flex-1 text-[26px] font-semibold wrap-anywhere text-text-primary lg:text-[28px]"
      >
        {{ code }}
      </strong>
      <KIconButton :label="t('classes.copyCode')" outline @click="copyText(code)">
        <Copy :size="18" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
    </div>
    <p class="text-tiny">{{ t('classes.inviteNote') }}</p>
    <KButton kind="secondary" size="sm" block @click="copyInviteLink">
      <template #leading>
        <Link :size="14" :stroke-width="2" aria-hidden="true" />
      </template>
      {{ t('classes.copyLink') }}
    </KButton>

    <div class="h-px bg-border-default" aria-hidden="true" />
    <div class="flex items-center gap-2">
      <KSwitch
        :model-value="props.enabled"
        :disabled="togglePending"
        data-toggle-join-code
        :label="t('classes.codeToggleLabel')"
        @update:model-value="toggleEnabled"
      />
      <span class="flex-1" />
      <KIconButton
        :label="t('classes.rotateCode')"
        size="sm"
        outline
        data-rotate-code
        @click="rotateOpen = true"
      >
        <RefreshCw :size="16" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
    </div>
    <p v-if="toggleError" role="alert" class="text-tiny text-status-danger">{{ toggleError }}</p>

    <KDialog :open="rotateOpen" :title="t('classes.rotateConfirm')" @close="rotateOpen = false">
      <p class="text-small">{{ t('classes.rotateConfirmHint') }}</p>
      <p
        v-if="rotateError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ rotateError }}
      </p>
      <template #footer>
        <KButton kind="ghost" @click="rotateOpen = false">{{ t('common.cancel') }}</KButton>
        <KButton :disabled="rotatePending" data-rotate-confirm-submit @click="rotate">
          {{ t('classes.rotateConfirmSubmit') }}
        </KButton>
      </template>
    </KDialog>
  </section>
</template>