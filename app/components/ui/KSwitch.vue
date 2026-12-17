<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    label: string
    disabled?: boolean
  }>(),
  { disabled: false },
)

const model = defineModel<boolean>({ required: true })
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="model"
    :disabled="props.disabled"
    class="flex items-center gap-3 rounded-lg text-left disabled:cursor-not-allowed disabled:opacity-50"
    @click="model = !model"
  >
    <span
      class="relative h-6 w-11 shrink-0 rounded-full transition-colors"
      :class="model ? 'bg-text-primary' : 'border border-border-strong bg-surface-secondary'"
      aria-hidden="true"
    >
      <span
        class="absolute top-0.5 left-0.5 size-5 rounded-full bg-surface-primary shadow transition-transform"
        :class="model && 'translate-x-5'"
      />
    </span>
    <span class="text-body text-text-primary">{{ props.label }}</span>
  </button>
</template>
