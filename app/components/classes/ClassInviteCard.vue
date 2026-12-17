<script setup lang="ts">
import { Copy, Link } from '@lucide/vue'
import KButton from '../ui/KButton.vue'
import KIconButton from '../ui/KIconButton.vue'

const props = defineProps<{
  code: string
}>()

const { t } = useI18n()

async function copyText(text: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard)
    await navigator.clipboard.writeText(text)
}

async function copyInviteLink() {
  if (typeof window === 'undefined') return
  await copyText(`${window.location.origin}/join?code=${encodeURIComponent(props.code)}`)
}
</script>

<template>
  <section
    class="flex flex-col gap-2.5 rounded-lg bg-surface-tertiary p-4 lg:p-5"
    :aria-label="t('classes.accessCode')"
  >
    <h2 class="text-label text-text-primary">{{ t('classes.accessCode') }}</h2>
    <div class="flex items-center gap-3">
      <strong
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
  </section>
</template>
