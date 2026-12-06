<script setup lang="ts">
import { NuxtLink } from '#components'

const props = withDefaults(
  defineProps<{
    label: string
    size?: 'sm' | 'md' | 'lg'
    outline?: boolean
    to?: string
  }>(),
  { size: 'md', to: undefined },
)

const sizes = {
  sm: 'size-8',
  md: 'size-9',
  lg: 'size-10',
}

const classes = computed(() => [
  'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border text-icon-default [&_svg]:size-4.5 [&_svg]:shrink-0',
  sizes[props.size],
  props.outline ? 'border-border-strong bg-surface-primary' : 'border-transparent bg-transparent',
])
</script>

<template>
  <component
    :is="to ? NuxtLink : 'button'"
    :to="to"
    type="button"
    :aria-label="label"
    :class="classes"
  >
    <slot />
  </component>
</template>
