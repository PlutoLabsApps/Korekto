<script setup lang="ts">
import type {
  StudentIdentificationDetail,
  StudentIdentificationDecision,
} from '~/types/submissions'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KSelect from '../ui/KSelect.vue'

const props = defineProps<{
  submissionId: string
}>()

const emit = defineEmits<{
  resolved: []
}>()

const { t } = useI18n()
const { fromFetchError } = useApiError()

const detail = ref<StudentIdentificationDetail | null>(null)
const loading = ref(false)
const pending = ref(false)
const formError = ref<string | null>(null)
const selectedStudent = ref('')
const resolvedStudentId = ref<string | null>(null)

const memberName = (studentId: string | null | undefined): string | null =>
  studentId ? (detail.value?.members.find((member) => member.id === studentId)?.name ?? null) : null

const visibleDecision = computed<StudentIdentificationDecision | null>(() => {
  if (!detail.value?.identification) return null
  return detail.value.identification.decision
})

const isResolvedView = computed(
  () =>
    resolvedStudentId.value !== null ||
    visibleDecision.value === 'teacher_confirmed' ||
    visibleDecision.value === 'teacher_corrected',
)

const showPanel = computed(
  () =>
    visibleDecision.value !== null &&
    visibleDecision.value !== 'no_name_found' &&
    (isResolvedView.value || detail.value !== null),
)

const isActionable = computed(
  () =>
    !isResolvedView.value &&
    (visibleDecision.value === 'auto_assigned' ||
      visibleDecision.value === 'needs_confirmation' ||
      visibleDecision.value === 'pending_created' ||
      visibleDecision.value === 'pending_reused'),
)

const harmfulName = computed(() => detail.value?.identification?.extractedName ?? null)
const harmfulConfidence = computed(() => detail.value?.identification?.confidence ?? null)

const harmfulTargetName = computed<string | null>(() => {
  if (visibleDecision.value === 'auto_assigned' || visibleDecision.value === 'needs_confirmation') {
    return memberName(detail.value?.identification?.matchedStudentId) ?? harmfulName.value
  }
  return null
})

const resolvedName = computed<string | null>(() => {
  if (!isResolvedView.value) return null
  return (
    memberName(resolvedStudentId.value) ??
    memberName(detail.value?.studentId) ??
    memberName(detail.value?.identification?.matchedStudentId) ??
    harmfulName.value
  )
})

const submitLabel = computed(() => {
  if (visibleDecision.value === 'pending_created' || visibleDecision.value === 'pending_reused') {
    return t('teacher.identification.pair')
  }
  if (visibleDecision.value === 'auto_assigned') {
    return t('teacher.identification.correct')
  }
  return t('teacher.identification.confirm')
})

const selectPlaceholder = computed(() =>
  visibleDecision.value === 'auto_assigned'
    ? t('teacher.identification.changeStudent')
    : t('teacher.submissions.assignPick'),
)

const canSubmit = computed(() => {
  if (!selectedStudent.value || pending.value) return false
  if (visibleDecision.value === 'auto_assigned') {
    return selectedStudent.value !== detail.value?.identification?.matchedStudentId
  }
  return true
})

function resetState() {
  detail.value = null
  formError.value = null
  selectedStudent.value = ''
  resolvedStudentId.value = null
}

async function loadDetail() {
  loading.value = true
  formError.value = null
  try {
    const data = await $fetch<StudentIdentificationDetail>(
      `/api/submissions/${props.submissionId}/student-identification`,
    )
    if (
      data.identification?.decision === 'needs_confirmation' &&
      data.identification.matchedStudentId
    ) {
      selectedStudent.value = data.identification.matchedStudentId
    } else {
      selectedStudent.value = ''
    }
    detail.value = data
  } catch {
    detail.value = null
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (!canSubmit.value) return
  pending.value = true
  formError.value = null
  try {
    await $fetch(`/api/submissions/${props.submissionId}/student-identification/resolve`, {
      method: 'POST',
      body: { studentId: selectedStudent.value },
    })
    resolvedStudentId.value = selectedStudent.value
    selectedStudent.value = ''
    emit('resolved')
  } catch (error) {
    formError.value = fromFetchError(error).formError
  } finally {
    pending.value = false
  }
}

watch(
  () => props.submissionId,
  () => {
    resetState()
    void loadDetail()
  },
)

onMounted(loadDetail)
</script>

<template>
  <section
    v-if="showPanel && detail"
    class="flex flex-col gap-3 rounded-lg border border-border-default bg-surface-primary p-4"
    data-identification-panel
    aria-labelledby="identification-title"
  >
    <header class="flex flex-wrap items-center gap-2">
      <h3 id="identification-title" class="flex-1 text-label text-text-primary">
        {{ t('teacher.identification.title') }}
      </h3>
      <KChip v-if="!isResolvedView" tone="warning" data-identification-ai-origin>
        {{ t('teacher.identification.aiOrigin') }}
      </KChip>
    </header>

    <template v-if="isResolvedView">
      <p
        role="status"
        class="rounded-md bg-status-success-bg p-3 text-small text-status-success"
        data-identification-resolved
      >
        {{ t('teacher.identification.resolved', { name: resolvedName ?? '' }) }}
      </p>
    </template>

    <template v-else>
      <p
        v-if="visibleDecision === 'auto_assigned'"
        class="text-small text-text-primary"
        data-identification-ai-assigned
      >
        {{ t('teacher.identification.aiAssigned', { name: harmfulTargetName ?? '' }) }}
      </p>
      <p
        v-else-if="visibleDecision === 'needs_confirmation'"
        class="text-small text-text-primary"
        data-identification-needs-confirmation
      >
        {{
          harmfulTargetName
            ? t('teacher.identification.needsConfirmation', { name: harmfulTargetName })
            : t('teacher.identification.needsConfirmationNoCandidate')
        }}
      </p>
      <p
        v-else-if="visibleDecision === 'pending_created' || visibleDecision === 'pending_reused'"
        class="text-small text-text-primary"
        data-identification-pending
      >
        {{ t('teacher.identification.pendingWarning') }}
      </p>
      <p
        v-if="visibleDecision === 'auto_assigned'"
        class="text-small text-text-secondary"
        data-identification-correction-hint
      >
        {{ t('teacher.identification.aiAssignedCorrectionHint') }}
      </p>

      <p v-if="harmfulName" class="text-small text-text-secondary" data-identification-extracted>
        {{ t('teacher.identification.extractedName') }}: {{ harmfulName }}
      </p>
      <p
        v-if="harmfulConfidence !== null"
        class="text-small text-text-secondary"
        data-identification-confidence
      >
        {{ t('teacher.identification.confidence') }}: {{ harmfulConfidence }}%
      </p>

      <form
        v-if="isActionable"
        class="flex flex-col gap-3"
        data-identification-form
        @submit.prevent="submit"
      >
        <KSelect
          id="identification-student"
          v-model="selectedStudent"
          :label="t('teacher.submissions.assignStudent')"
          :disabled="pending"
          data-identification-student
        >
          <option value="" disabled>
            {{ selectPlaceholder }}
          </option>
          <option v-for="member in detail.members" :key="member.id" :value="member.id">
            {{ member.name }}
          </option>
        </KSelect>
        <p
          v-if="formError"
          class="text-tiny text-status-danger"
          data-identification-error
          role="alert"
        >
          {{ formError }}
        </p>
        <div class="flex justify-end pt-1">
          <KButton
            type="submit"
            :disabled="!canSubmit"
            data-identification-submit
            data-identification-submit-action
          >
            {{ submitLabel }}
          </KButton>
        </div>
      </form>
    </template>
  </section>
</template>
