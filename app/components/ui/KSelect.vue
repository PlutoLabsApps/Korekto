<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  id?: string
  label: string
  hint?: string
  error?: string
}>()

const model = defineModel<string | number>({ default: '' })
const generatedId = useId()
const selectId = computed(() => props.id ?? `select-${generatedId}`)
const hintId = computed(() => `${selectId.value}-hint`)
const errorId = computed(() => `${selectId.value}-error`)
const describedBy = computed(() => {
  const ids: string[] = []
  if (props.hint) ids.push(hintId.value)
  if (props.error) ids.push(errorId.value)
  return ids.length ? ids.join(' ') : undefined
})
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="selectId" class="text-label text-text-primary">{{ label }}</label>
    <p v-if="hint" :id="hintId" class="text-tiny text-text-secondary">{{ hint }}</p>
    <select
      :id="selectId"
      v-model="model"
      v-bind="$attrs"
      :aria-invalid="props.error ? 'true' : undefined"
      :aria-describedby="describedBy"
      :class="[
        'h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary disabled:cursor-not-allowed disabled:opacity-50',
        props.error && 'border-status-danger',
      ]"
    >
      <slot />
    </select>
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
</template>
