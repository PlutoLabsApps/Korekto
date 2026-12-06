<script setup lang="ts">
import { Info } from '@lucide/vue'
</script>

<template>
  <div class="flex items-start gap-2.5 rounded-md bg-surface-tertiary p-3 text-text-secondary">
    <Info class="mt-0.5 shrink-0" :size="16" :stroke-width="2" aria-hidden="true" />
    <p class="text-small"><slot /></p>
  </div>
</template>
