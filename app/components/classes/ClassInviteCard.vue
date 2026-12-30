<script setup lang="ts">
import { Copy } from '@lucide/vue'
import KIconButton from '../ui/KIconButton.vue'

const props = defineProps<{
  code: string
}>()

const { t } = useI18n()

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

async function writeClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return false
  }
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function flashCopied() {
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
  }, 2_000)
}

async function copyCode() {
  if (await writeClipboard(props.code)) {
    flashCopied()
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
      <KIconButton :label="t('classes.copyCode')" outline data-copy-code @click="copyCode">
        <Copy :size="18" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
    </div>
    <p v-if="copied" role="status" class="text-tiny text-status-success">
      {{ t('classes.copied') }}
    </p>
    <p class="text-tiny">{{ t('classes.inviteNote') }}</p>
  </section>
</template>
