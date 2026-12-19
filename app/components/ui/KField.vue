<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'
import KIconButton from './KIconButton.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    label: string
    multiline?: boolean
    type?: string
    hint?: string
    error?: string
    passwordToggle?: boolean
  }>(),
  { id: undefined, type: 'text', hint: undefined, error: undefined, passwordToggle: false },
)

const model = defineModel<string | number>({ default: '' })
const { t } = useI18n()
const generatedId = useId()
const inputId = computed(() => props.id ?? `field-${generatedId}`)
const revealed = ref(false)
const inputType = computed(() => {
  if (!props.passwordToggle) {
    return props.type
  }
  return revealed.value ? 'text' : 'password'
})
const hintId = computed(() => `${inputId.value}-hint`)
const errorId = computed(() => `${inputId.value}-error`)
const describedBy = computed(() => {
  const ids: string[] = []
  if (props.hint) ids.push(hintId.value)
  if (props.error) ids.push(errorId.value)
  return ids.length ? ids.join(' ') : undefined
})
const classes =
  'w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary placeholder:text-text-tertiary disabled:cursor-not-allowed disabled:opacity-50'
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="inputId" class="text-label text-text-primary">{{ label }}</label>
    <p v-if="hint" :id="hintId" class="text-tiny text-text-secondary">{{ hint }}</p>
    <textarea
      v-if="multiline"
      :id="inputId"
      v-model="model"
      v-bind="$attrs"
      :aria-invalid="props.error ? 'true' : undefined"
      :aria-describedby="describedBy"
      :class="[classes, 'h-24 resize-y py-3']"
    />
    <!-- prettier-ignore -->
    <div v-else class="relative">
      <input
        :id="inputId"
        v-model="model"
        v-bind="$attrs"
        :type="inputType"
        :aria-invalid="props.error ? 'true' : undefined"
        :aria-describedby="describedBy"
        :class="[classes, 'h-10', props.error && 'border-status-danger', props.passwordToggle && 'pr-10']"
      >
      <KIconButton
        v-if="props.passwordToggle"
        class="absolute top-1/2 right-1 -translate-y-1/2"
        size="sm"
        outline
        :data-toggle-password="inputId"
        :label="revealed ? t('a11y.hidePassword') : t('a11y.showPassword')"
        @click="revealed = !revealed"
      >
        <Eye v-if="revealed" :size="16" :stroke-width="2" aria-hidden="true" />
        <EyeOff v-else :size="16" :stroke-width="2" aria-hidden="true" />
      </KIconButton>
    </div>
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
</template>
