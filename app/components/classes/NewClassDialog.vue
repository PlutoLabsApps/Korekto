<script setup lang="ts">
import type { ApiClassDetail } from '../../types/korekto'
import KDialog from '../ui/KDialog.vue'
import NewClassForm from './NewClassForm.vue'

defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
  created: [value: ApiClassDetail]
}>()

const { t } = useI18n()
</script>

<template>
  <KDialog :open="open" :title="t('classes.newClass')" @close="emit('close')">
    <NewClassForm @cancel="emit('close')" @created="emit('created', $event)" />
  </KDialog>
</template>
