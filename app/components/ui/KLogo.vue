<script setup lang="ts">
import { Check } from '@lucide/vue'
</script>

<template>
  <div class="inline-flex items-center gap-2.5 text-text-primary">
    <span class="grid size-7 place-items-center rounded-[7px] bg-surface-inverse text-text-inverse">
      <Check :size="16" :stroke-width="2" aria-hidden="true" />
    </span>
    <span class="text-xl font-semibold">Korekto</span>
  </div>
</template>
