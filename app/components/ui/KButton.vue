<script setup lang="ts">
import { NuxtLink } from '#components'

const props = withDefaults(
  defineProps<{
    kind?: 'primary' | 'secondary' | 'ghost'
    size?: 'sm' | 'md' | 'lg'
    to?: string
    type?: 'button' | 'submit'
    block?: boolean
    disabled?: boolean
  }>(),
  { kind: 'primary', size: 'md', to: undefined, type: 'button' },
)

const kinds = {
  primary: 'border-transparent bg-text-primary text-text-inverse',
  secondary: 'border-border-strong bg-surface-primary text-text-primary',
  ghost: 'border-transparent bg-transparent text-text-primary',
}

const sizes = {
  sm: 'h-8 gap-2 px-3 text-small',
  md: 'h-9 gap-2 px-4 text-body',
  lg: 'h-11 gap-2 px-5 text-body',
}

const attrs = useAttrs()
const hasHiddenClass = computed(() =>
  String(attrs.class ?? '')
    .split(/\s+/)
    .includes('hidden'),
)

const classes = computed(() => [
  !hasHiddenClass.value && 'inline-flex',
  'shrink-0 cursor-pointer items-center justify-center rounded-full border font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50',
  kinds[props.kind],
  sizes[props.size],
  props.block && 'w-full',
])

function preventDisabledNavigation(event: MouseEvent) {
  if (!props.to || !props.disabled) return
  event.preventDefault()
  event.stopPropagation()
}
</script>

<template>
  <component
    :is="to ? NuxtLink : 'button'"
    :to="to"
    :type="to ? undefined : type"
    :disabled="to ? undefined : disabled"
    :aria-disabled="to && disabled ? 'true' : undefined"
    :tabindex="to && disabled ? -1 : undefined"
    :class="classes"
    @click="preventDisabledNavigation"
  >
    <slot name="leading" />
    <slot />
  </component>
</template>
