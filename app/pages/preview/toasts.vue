<script setup lang="ts">
import type { ToastType } from '~/composables/useToast'

definePageMeta({ layout: 'preview' })

const { t } = useI18n()
const toast = useToast()
const types: ToastType[] = ['info', 'success', 'warning', 'error', 'loading']

const type = ref<ToastType>('success')
const title = ref(t('preview.toasts.defaultTitle'))
const description = ref('')
const duration = ref('')
const actionFails = ref(false)

function send() {
  toast.show(type.value, title.value || t(`preview.toasts.types.${type.value}`), {
    description: description.value || undefined,
    duration: duration.value === '' ? undefined : Number(duration.value),
  })
}

function sendBurst() {
  for (const item of types.filter((item) => item !== 'loading')) {
    toast.show(item, t(`preview.toasts.types.${item}`))
  }
}

async function simulateAction() {
  const action = new Promise((resolve, reject) =>
    setTimeout(() => (actionFails.value ? reject(new Error('fail')) : resolve(null)), 1500),
  )
  try {
    await toast.promise(action, {
      loading: t('preview.toasts.saving'),
      success: t('preview.toasts.saved'),
      error: t('preview.toasts.failed'),
    })
  } catch {
    // The error toast is the whole outcome here.
  }
}
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-2">
    <UiCard class="space-y-4">
      <h2 class="font-semibold">{{ t('preview.toasts.custom') }}</h2>
      <div>
        <span class="text-sm font-medium text-slate-800">{{ t('preview.toasts.type') }}</span>
        <div class="mt-1.5 flex flex-wrap gap-2">
          <label
            v-for="item in types"
            :key="item"
            class="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm"
            :class="type === item ? 'border-primary-600 bg-primary-50' : 'border-slate-300'"
          >
            <input v-model="type" type="radio" :value="item" />
            {{ t(`preview.toasts.types.${item}`) }}
          </label>
        </div>
      </div>
      <FormField id="toast-title" v-model="title" :label="t('preview.toasts.title')" />
      <div>
        <label for="toast-description" class="block text-sm font-medium text-slate-800">
          {{ t('preview.toasts.description') }}
        </label>
        <textarea
          id="toast-description"
          v-model="description"
          rows="3"
          class="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2"
        />
        <button
          type="button"
          class="mt-1 text-sm text-primary-700 hover:underline"
          @click="description = t('preview.toasts.longText')"
        >
          {{ t('preview.toasts.insertLong') }}
        </button>
      </div>
      <FormField
        id="toast-duration"
        v-model="duration"
        :label="t('preview.toasts.duration')"
        :hint="t('preview.toasts.durationHint')"
        type="number"
        min="0"
      />
      <div class="flex flex-wrap gap-2">
        <UiButton @click="send">{{ t('preview.toasts.add') }}</UiButton>
        <UiButton variant="secondary" @click="toast.clear()">
          {{ t('preview.toasts.clear') }}
        </UiButton>
      </div>
    </UiCard>

    <UiCard class="space-y-4">
      <h2 class="font-semibold">{{ t('preview.toasts.action') }}</h2>
      <p class="text-sm text-slate-600">{{ t('preview.toasts.actionHint') }}</p>
      <label class="flex items-center gap-2 text-sm">
        <input v-model="actionFails" type="checkbox" />
        {{ t('preview.toasts.actionFails') }}
      </label>
      <div class="flex flex-wrap gap-2">
        <UiButton @click="simulateAction">{{ t('preview.toasts.run') }}</UiButton>
        <UiButton variant="secondary" @click="sendBurst">{{ t('preview.toasts.burst') }}</UiButton>
      </div>
    </UiCard>
  </div>
</template>
