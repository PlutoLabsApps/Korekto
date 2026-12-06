<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  id?: string
  label: string
  hint?: string
}>()

const model = defineModel<string | number>({ default: '' })
const generatedId = useId()
const selectId = computed(() => props.id ?? `select-${generatedId}`)
const hintId = computed(() => `${selectId.value}-hint`)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="selectId" class="text-label text-text-primary">{{ label }}</label>
    <p v-if="hint" :id="hintId" class="text-tiny text-text-secondary">{{ hint }}</p>
    <select
      :id="selectId"
      v-model="model"
      v-bind="$attrs"
      :aria-describedby="hint ? hintId : undefined"
      class="h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
    >
      <slot />
    </select>
  </div>
</template>
