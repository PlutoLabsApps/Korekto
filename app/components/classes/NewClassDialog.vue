<script setup lang="ts">
import KDialog from '../ui/KDialog.vue'
import NewClassForm from './NewClassForm.vue'

defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
  create: [value: { name: string; subject: string; schoolYear: string }]
}>()
</script>

<template>
  <KDialog :open="open" title="Nová třída" @close="emit('close')">
    <NewClassForm @cancel="emit('close')" @create="emit('create', $event)" />
  </KDialog>
</template>
