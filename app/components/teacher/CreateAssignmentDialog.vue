<script setup lang="ts">
import type { AssignmentDto } from '~/composables/useAssignments'
import KDialog from '../ui/KDialog.vue'
import AssignmentForm from './AssignmentForm.vue'

const props = defineProps<{
  open: boolean
  assignment?: AssignmentDto | null
}>()

const emit = defineEmits<{
  close: []
  created: [assignmentId: string]
  saved: []
}>()

const { t } = useI18n()
const title = computed(() =>
  props.assignment ? t('assignments.editAssignment') : t('teacher.newAssignment'),
)

function onSaved() {
  emit('close')
  emit('saved')
}
</script>

<template>
  <KDialog :open="open" :title="title" @close="emit('close')">
    <AssignmentForm
      :active="open"
      :assignment="assignment"
      @cancel="emit('close')"
      @created="emit('created', $event)"
      @saved="onSaved"
    />
  </KDialog>
</template>
