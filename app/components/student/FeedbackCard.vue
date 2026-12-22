<script setup lang="ts">
defineProps<{ feedback: string }>()
</script>

<template>
  <section
    class="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-4"
  >
    <h2 class="text-label text-text-primary">{{ $t('student.feedbackTitle') }}</h2>
    <p class="whitespace-pre-line text-body text-text-primary">{{ feedback }}</p>
  </section>
</template>
