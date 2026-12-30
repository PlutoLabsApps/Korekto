<script setup lang="ts">
import { UserPlus } from '@lucide/vue'
import type { ClassMemberDto } from '~/types/submissions'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KSelect from '../ui/KSelect.vue'

const props = defineProps<{
  open: boolean
  submissionId: string
  classId: string
  currentStudentId: string | null
}>()

const emit = defineEmits<{
  close: []
  done: []
}>()

const { t } = useI18n()
const { fromFetchError } = useApiError()

const members = ref<ClassMemberDto[]>([])
const selectedStudent = ref('')
const loadingMembers = ref(false)
const pending = ref(false)
const formError = ref<string | null>(null)
const correcting = computed(() => props.currentStudentId !== null)

async function loadMembers() {
  loadingMembers.value = true
  formError.value = null
  try {
    const data = await $fetch<{ members: ClassMemberDto[] }>(
      `/api/classes/${props.classId}/members`,
    )
    members.value = data.members.filter((member) => member.status === 'active')
  } catch (error) {
    formError.value = fromFetchError(error).formError
  } finally {
    loadingMembers.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    selectedStudent.value = props.currentStudentId ?? ''
    members.value = []
    void loadMembers()
  },
  { immediate: true },
)

async function submit() {
  if (!selectedStudent.value) return
  pending.value = true
  formError.value = null
  try {
    await $fetch(`/api/submissions/${props.submissionId}/assign`, {
      method: 'PATCH',
      body: { studentId: selectedStudent.value },
    })
    emit('done')
  } catch (error) {
    const parsed = fromFetchError(error)
    formError.value = parsed.formError ?? Object.values(parsed.fieldErrors)[0] ?? null
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <KDialog
    :open="props.open"
    :title="
      correcting
        ? t('teacher.submissions.correctAssignDialog')
        : t('teacher.submissions.assignDialog')
    "
    @close="emit('close')"
  >
    <form class="flex flex-col gap-4" data-assign-form @submit.prevent="submit">
      <KSelect
        id="assign-student"
        v-model="selectedStudent"
        :label="t('teacher.submissions.assignStudent')"
        :disabled="loadingMembers || pending"
        data-assign-student
      >
        <option value="" disabled>
          {{ loadingMembers ? t('common.loading') : t('teacher.submissions.assignPick') }}
        </option>
        <option v-for="member in members" :key="member.studentId" :value="member.studentId">
          {{ member.name }}
        </option>
      </KSelect>
      <p v-if="formError" class="text-tiny text-status-danger" data-assign-error>
        {{ formError }}
      </p>
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="pending" @click="emit('close')">
          {{ t('common.cancel') }}
        </KButton>
        <KButton type="submit" :disabled="pending || !selectedStudent" data-assign-submit>
          <template #leading>
            <UserPlus :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{
            t(
              correcting
                ? 'teacher.submissions.correctAssignSubmit'
                : 'teacher.submissions.assignSubmit',
            )
          }}
        </KButton>
      </div>
    </form>
  </KDialog>
</template>
