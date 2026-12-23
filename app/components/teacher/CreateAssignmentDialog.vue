<script setup lang="ts">
import {
  ASSIGNMENT_MESSAGE_PARAMS,
  MAX_POINTS_LIMIT,
  createAssignmentSchema,
  criteriaPointsSum,
  criteriaReplaceSchema,
  updateAssignmentSchema,
  type AssignmentCriterionInput,
  type UpdateAssignmentInput,
} from '#shared/utils/assignments'
import {
  formatPoints,
  type AssignmentDto,
  type ClassDto,
  type CriteriaRow,
} from '~/composables/useAssignments'
import type { FieldErrors } from '~/composables/useApiError'
import CriteriaEditor from './CriteriaEditor.vue'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KDateTimePicker from '../ui/KDateTimePicker.vue'
import KField from '../ui/KField.vue'
import KSelect from '../ui/KSelect.vue'

const props = defineProps<{
  open: boolean
  assignment?: AssignmentDto | null
}>()

const emit = defineEmits<{
  close: []
  created: [assignmentId: string]
  saved: []
}>()

const { t, locale } = useI18n()
const { fromFetchError, fromZodError } = useApiError(() => ({
  ...ASSIGNMENT_MESSAGE_PARAMS,
  maxPointsMax: formatPoints(MAX_POINTS_LIMIT, locale.value),
}))

const classId = ref('')
const title = ref('')
const description = ref('')
const gradingNotes = ref('')
const dueAt = ref('')
const maxPoints = ref('')
const criteriaRows = ref<CriteriaRow[]>([])
const criteriaInitial = ref('')
const classes = ref<ClassDto[]>([])
const formError = ref<string | null>(null)
const fieldErrors = ref<FieldErrors>({})
const pending = ref(false)
const classesLoading = ref(false)

const isEdit = computed(() => Boolean(props.assignment))
const assignmentId = computed(() => props.assignment?.id ?? '')
const classOptions = computed(() => {
  if (props.assignment) {
    return [{ value: props.assignment.classId, label: props.assignment.className }]
  }
  return classes.value.map((classItem) => ({ value: classItem.id, label: classItem.name }))
})

function toCriteriaRows(criteria: AssignmentDto['criteria']): CriteriaRow[] {
  return criteria.map((criterion) => ({
    id: criterion.id,
    name: criterion.name,
    description: criterion.description,
    maxPoints: String(criterion.maxPoints),
  }))
}

function toDatetimeLocal(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

function resetForm() {
  title.value = ''
  description.value = ''
  gradingNotes.value = ''
  dueAt.value = ''
  maxPoints.value = ''
  criteriaRows.value = []
  formError.value = null
  fieldErrors.value = {}
}

function fillFromAssignment(assignment: AssignmentDto) {
  classId.value = assignment.classId
  title.value = assignment.title
  description.value = assignment.description
  gradingNotes.value = assignment.gradingNotes ?? ''
  dueAt.value = toDatetimeLocal(assignment.dueAt)
  maxPoints.value = String(assignment.maxPoints)
  criteriaRows.value = toCriteriaRows(assignment.criteria)
  criteriaInitial.value = JSON.stringify(criterionPayload())
  formError.value = null
  fieldErrors.value = {}
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    if (props.assignment) {
      fillFromAssignment(props.assignment)
      return
    }
    resetForm()
    if (classes.value.length === 0) {
      classesLoading.value = true
      try {
        const { classes: fetched } = await $fetch<{ classes: ClassDto[] }>('/api/classes')
        classes.value = fetched.filter((classItem) => !classItem.archivedAt)
      } finally {
        classesLoading.value = false
      }
    }
    classId.value = classes.value[0]?.id ?? ''
  },
  { immediate: true },
)

function criterionPayload(): AssignmentCriterionInput[] {
  return criteriaRows.value.map((row, index) => ({
    name: row.name.trim(),
    description: row.description,
    maxPoints: Number(row.maxPoints),
    position: index + 1,
  }))
}

async function submit() {
  formError.value = null
  fieldErrors.value = {}

  const criteria = criterionPayload()
  // Normalize the (possibly numeric) input; empty stays NaN so the schema
  // reports "required" instead of "must be positive".
  const maxPointsInput = String(maxPoints.value).trim()
  const scalars = {
    title: title.value,
    description: description.value,
    gradingNotes: gradingNotes.value,
    dueAt: dueAt.value ? new Date(dueAt.value).toISOString() : null,
    maxPoints: maxPointsInput === '' ? Number.NaN : Number(maxPointsInput),
  }

  const mergedErrors: FieldErrors = {}
  if (isEdit.value) {
    const criteriaResult = criteriaReplaceSchema.safeParse({ criteria })
    if (!criteriaResult.success) {
      Object.assign(mergedErrors, fromZodError(criteriaResult.error))
    } else if (
      criteria.length > 0 &&
      !Number.isNaN(scalars.maxPoints) &&
      criteriaPointsSum(criteria) !== Math.round(scalars.maxPoints * 100) / 100
    ) {
      mergedErrors.criteria = t('validation.assignmentCriteriaSum')
    }
  }

  const scalarResult = isEdit.value
    ? updateAssignmentSchema.safeParse(scalars)
    : createAssignmentSchema.safeParse({
        ...scalars,
        dueAt: scalars.dueAt ?? undefined,
        criteria: criteria.length > 0 ? criteria : undefined,
      })
  if (!scalarResult.success) Object.assign(mergedErrors, fromZodError(scalarResult.error))

  fieldErrors.value = mergedErrors
  if (Object.keys(mergedErrors).length > 0) return

  pending.value = true
  try {
    if (isEdit.value) {
      // The rubric becomes immutable once referenced (T24+), so an edit must not
      // replace an unchanged rubric; maxPoints then travels with the replaced one
      // so the sum invariant is validated against the new value in one transaction.
      const criteriaChanged = JSON.stringify(criterionPayload()) !== criteriaInitial.value
      const patchBody: UpdateAssignmentInput = {
        title: scalars.title,
        description: scalars.description,
        gradingNotes: scalars.gradingNotes,
        dueAt: scalars.dueAt,
      }
      // A non-empty rubric already fails the client-side sum check when maxPoints
      // changes, so a PATCH-carried maxPoints only ever applies to an empty rubric.
      if (
        !criteriaChanged &&
        props.assignment &&
        scalars.maxPoints !== props.assignment.maxPoints
      ) {
        patchBody.maxPoints = scalars.maxPoints
      }
      await $fetch(`/api/assignments/${assignmentId.value}`, { method: 'PATCH', body: patchBody })
      if (criteriaChanged) {
        await $fetch(`/api/assignments/${assignmentId.value}/criteria`, {
          method: 'PUT',
          body: { criteria, maxPoints: scalars.maxPoints },
        })
      }
      emit('close')
      emit('saved')
      return
    }

    const { assignment } = await $fetch<{ assignment: AssignmentDto }>(
      `/api/classes/${classId.value}/assignments`,
      {
        method: 'POST',
        body: {
          title: scalars.title,
          description: scalars.description,
          gradingNotes: scalars.gradingNotes,
          maxPoints: scalars.maxPoints,
          ...(scalars.dueAt ? { dueAt: scalars.dueAt } : {}),
          ...(criteria.length > 0 ? { criteria } : {}),
        },
      },
    )
    emit('close')
    emit('created', assignment.id)
  } catch (error) {
    const parsed = fromFetchError(error)
    formError.value = parsed.formError
    fieldErrors.value = parsed.fieldErrors
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <KDialog
    :open="open"
    :title="isEdit ? t('assignments.editAssignment') : t('teacher.newAssignment')"
    @close="emit('close')"
  >
    <form
      id="create-assignment-form"
      novalidate
      class="flex flex-col gap-4"
      @submit.prevent="submit"
    >
      <p
        v-if="formError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ formError }}
      </p>
      <KField
        id="assignment-name"
        v-model="title"
        :label="t('teacher.name')"
        :error="fieldErrors.title"
        required
      />
      <div class="flex gap-3">
        <KSelect
          id="assignment-class"
          v-model="classId"
          :label="t('teacher.classLabel')"
          class="flex-1"
          :disabled="isEdit"
          :options="classOptions"
        />
        <KField
          id="assignment-points"
          v-model="maxPoints"
          :label="t('teacher.maxPoints')"
          type="number"
          min="0.01"
          step="0.01"
          class="w-[140px] shrink-0"
          :error="fieldErrors.maxPoints"
          required
        />
      </div>
      <KDateTimePicker
        id="assignment-due"
        v-model="dueAt"
        :label="t('teacher.dueDate')"
        :error="fieldErrors.dueAt"
      />
      <fieldset data-criteria-editor class="flex flex-col gap-2">
        <legend class="text-label text-text-primary">{{ t('assignments.criteriaTitle') }}</legend>
        <CriteriaEditor
          v-model="criteriaRows"
          :max-points="maxPoints"
          :error-id="fieldErrors.criteria ? 'assignment-criteria-error' : undefined"
        />
        <p
          v-if="fieldErrors.criteria"
          id="assignment-criteria-error"
          class="text-tiny text-status-danger"
        >
          {{ fieldErrors.criteria }}
        </p>
      </fieldset>
      <KField
        id="assignment-description"
        v-model="description"
        :label="t('teacher.instructions')"
        multiline
        :error="fieldErrors.description"
      />
      <KField
        id="assignment-grading-notes"
        v-model="gradingNotes"
        :label="t('teacher.gradingNotes')"
        multiline
      />
    </form>
    <template #footer>
      <KButton kind="ghost" @click="emit('close')">{{ t('common.cancel') }}</KButton>
      <KButton
        type="submit"
        form="create-assignment-form"
        :disabled="pending || (!isEdit && classesLoading)"
      >
        {{ isEdit ? t('assignments.saveChanges') : t('teacher.createAssignment') }}
      </KButton>
    </template>
  </KDialog>
</template>
