<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    label: string
    multiline?: boolean
    type?: string
    hint?: string
    error?: string
  }>(),
  { id: undefined, type: 'text', hint: undefined, error: undefined },
)

const model = defineModel<string | number>({ default: '' })
const generatedId = useId()
const inputId = computed(() => props.id ?? `field-${generatedId}`)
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
    <input
      v-else
      :id="inputId"
      v-model="model"
      v-bind="$attrs"
      :type="type"
      :aria-invalid="props.error ? 'true' : undefined"
      :aria-describedby="describedBy"
      :class="[classes, 'h-10', props.error && 'border-status-danger']"
    >
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
</template>
