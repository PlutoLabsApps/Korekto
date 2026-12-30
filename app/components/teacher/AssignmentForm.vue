<script setup lang="ts">
import {
  ASSIGNMENT_MESSAGE_PARAMS,
  MAX_POINTS_LIMIT,
  ASSIGNMENT_SOURCE_IMAGE_MIME_TYPES,
  ASSIGNMENT_SOURCE_IMAGE_FILENAME_MAX_LENGTH,
  MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES,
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
import { LoaderCircle } from '@lucide/vue'
import CriteriaEditor from './CriteriaEditor.vue'
import KButton from '../ui/KButton.vue'
import KDateTimePicker from '../ui/KDateTimePicker.vue'
import KField from '../ui/KField.vue'
import KProgress from '../ui/KProgress.vue'
import KSelect from '../ui/KSelect.vue'

const props = withDefaults(
  defineProps<{
    assignment?: AssignmentDto | null
    active?: boolean
  }>(),
  { assignment: null, active: true },
)

const emit = defineEmits<{
  cancel: []
  created: [assignmentId: string]
  saved: []
}>()

const { t, locale } = useI18n()
const { fromFetchError, fromZodError, translate } = useApiError(() => ({
  ...ASSIGNMENT_MESSAGE_PARAMS,
  maxPointsMax: formatPoints(MAX_POINTS_LIMIT, locale.value),
  maxFileSizeBytes: new Intl.NumberFormat(locale.value === 'cs' ? 'cs-CZ' : 'en-US').format(
    MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES,
  ),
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
const sourceFile = ref<File | null>(null)
const sourceUploading = ref(false)
const sourceError = ref<string | null>(null)
const sourceDraftStatus = ref<'success' | 'unreliable' | null>(null)
const sourceFileInput = ref<HTMLInputElement | null>(null)
const sourceProgress = ref(0)
const sourceStepIndex = ref(0)
const sourceElapsedSeconds = ref(0)
let sourceProgressTimer: ReturnType<typeof setInterval> | null = null

const SOURCE_STEP_THRESHOLDS_MS = [0, 2500, 7000, 14000, 24000]
const sourceSteps = computed(() => [
  t('assignments.aiCriteriaStepUpload'),
  t('assignments.aiCriteriaStepRead'),
  t('assignments.aiCriteriaStepAnalyse'),
  t('assignments.aiCriteriaStepDraft'),
  t('assignments.aiCriteriaStepFinish'),
])
const sourceProgressValue = computed(() => Math.round(sourceProgress.value))

function stopSourceProgress() {
  if (sourceProgressTimer !== null) {
    clearInterval(sourceProgressTimer)
    sourceProgressTimer = null
  }
}

function startSourceProgress() {
  stopSourceProgress()
  const startedAt = Date.now()
  sourceProgress.value = 4
  sourceStepIndex.value = 0
  sourceElapsedSeconds.value = 0
  sourceProgressTimer = setInterval(() => {
    const elapsedMs = Date.now() - startedAt
    sourceElapsedSeconds.value = Math.floor(elapsedMs / 1000)
    let step = 0
    SOURCE_STEP_THRESHOLDS_MS.forEach((threshold, index) => {
      if (elapsedMs >= threshold) step = index
    })
    sourceStepIndex.value = step
    sourceProgress.value = Math.min(
      92,
      sourceProgress.value + Math.max(0.4, (92 - sourceProgress.value) * 0.08),
    )
  }, 200)
}

onBeforeUnmount(stopSourceProgress)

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
  stopSourceProgress()
  sourceUploading.value = false
  title.value = ''
  description.value = ''
  gradingNotes.value = ''
  dueAt.value = ''
  maxPoints.value = ''
  criteriaRows.value = []
  formError.value = null
  fieldErrors.value = {}
  sourceFile.value = null
  sourceError.value = null
  sourceDraftStatus.value = null
  if (sourceFileInput.value) sourceFileInput.value.value = ''
}

function fillFromAssignment(assignment: AssignmentDto) {
  stopSourceProgress()
  sourceUploading.value = false
  classId.value = assignment.classId
  title.value = assignment.title
  description.value = assignment.description
  gradingNotes.value = assignment.gradingNotes ?? ''
  dueAt.value = toDatetimeLocal(assignment.dueAt)
  maxPoints.value = String(assignment.maxPoints)
  criteriaRows.value = toCriteriaRows(assignment.criteria)
  sourceFile.value = null
  sourceError.value = null
  sourceDraftStatus.value = null
  if (sourceFileInput.value) sourceFileInput.value.value = ''
  criteriaInitial.value = JSON.stringify(criterionPayload())
  formError.value = null
  fieldErrors.value = {}
}

watch(
  () => props.active,
  async (active) => {
    if (!active) return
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

async function requestCriteriaDraft(file: File): Promise<void> {
  sourceUploading.value = true
  sourceError.value = null
  sourceDraftStatus.value = null
  startSourceProgress()
  try {
    const body = new FormData()
    body.append('file', file, file.name)
    if (title.value.trim()) body.append('title', title.value)
    if (description.value.trim()) body.append('description', description.value)
    if (gradingNotes.value.trim()) body.append('gradingNotes', gradingNotes.value)
    const maxPointsHint = Number(maxPoints.value)
    if (Number.isFinite(maxPointsHint) && maxPointsHint > 0) {
      body.append('maxPoints', String(maxPointsHint))
    }
    const result = await $fetch<{
      criteria: { name: string; description: string; maxPoints: number }[]
      reliable: boolean
    }>(`/api/classes/${classId.value}/assignments/ai-criteria`, {
      method: 'POST',
      body,
    })
    if (result.criteria.length > 0 && result.reliable) {
      const hasManualCriteria = criteriaRows.value.some(
        (row) =>
          row.name.trim() !== '' || row.description.trim() !== '' || row.maxPoints.trim() !== '',
      )
      if (hasManualCriteria) {
        criteriaRows.value = [
          ...criteriaRows.value,
          ...result.criteria
            .filter(
              (criterion) =>
                !criteriaRows.value.some(
                  (row) =>
                    row.name.trim().toLowerCase() === criterion.name.trim().toLowerCase() &&
                    String(row.maxPoints) === String(criterion.maxPoints),
                ),
            )
            .map((criterion) => ({
              id: crypto.randomUUID(),
              name: criterion.name,
              description: criterion.description,
              maxPoints: String(criterion.maxPoints),
            })),
        ]
      } else {
        criteriaRows.value = result.criteria.map((criterion) => ({
          id: crypto.randomUUID(),
          name: criterion.name,
          description: criterion.description,
          maxPoints: String(criterion.maxPoints),
        }))
        if (!String(maxPoints.value).trim()) {
          maxPoints.value = String(criteriaPointsSum(result.criteria))
        }
      }
      sourceDraftStatus.value = 'success'
      return
    }
    sourceDraftStatus.value = 'unreliable'
  } catch (error) {
    const parsed = fromFetchError(error)
    sourceError.value = parsed.formError
    sourceDraftStatus.value = null
  } finally {
    stopSourceProgress()
    sourceUploading.value = false
  }
}

function onSourceFileChange(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null
  if (!file) {
    sourceFile.value = null
    return
  }
  if (
    !(ASSIGNMENT_SOURCE_IMAGE_MIME_TYPES as readonly string[]).includes(file.type) ||
    file.size === 0 ||
    file.size > MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES ||
    file.name.length > ASSIGNMENT_SOURCE_IMAGE_FILENAME_MAX_LENGTH
  ) {
    sourceFile.value = null
    sourceError.value = translate('validation.assignmentSourceImageType')
    if (sourceFileInput.value) sourceFileInput.value.value = ''
    return
  }
  if (isEdit.value || !isUuidLike(classId.value)) {
    sourceFile.value = null
    sourceError.value = t('assignments.aiCriteriaBlockedClass')
    if (sourceFileInput.value) sourceFileInput.value.value = ''
    return
  }
  sourceFile.value = file
  void requestCriteriaDraft(file)
}

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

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
  <form id="create-assignment-form" novalidate class="flex flex-col gap-4" @submit.prevent="submit">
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
    <div
      v-if="!isEdit"
      class="flex flex-col gap-2"
      data-ai-criteria-upload
      :aria-busy="sourceUploading"
    >
      <label for="assignment-source-image" class="text-label text-text-primary">
        {{ t('assignments.aiCriteriaUploadLabel') }}
      </label>
      <input
        id="assignment-source-image"
        ref="sourceFileInput"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        :disabled="sourceUploading"
        data-ai-criteria-upload-input
        class="w-full cursor-pointer rounded-[10px] border border-border-strong bg-surface-primary px-3 py-2 text-body text-text-primary file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-tertiary file:px-3 file:py-1.5 file:text-small file:text-text-primary disabled:cursor-wait disabled:opacity-60"
        @change="onSourceFileChange"
      />
      <p class="text-tiny text-text-secondary">{{ t('assignments.aiCriteriaUploadHint') }}</p>
      <div
        v-if="sourceUploading"
        data-ai-criteria-loading
        class="flex flex-col gap-2 rounded-md border border-border-default bg-surface-secondary px-3 py-2.5"
      >
        <div
          data-ai-criteria-loading-line
          class="flex items-center gap-2 overflow-hidden whitespace-nowrap"
        >
          <LoaderCircle
            class="size-4 shrink-0 motion-safe:animate-spin text-text-primary"
            aria-hidden="true"
          />
          <span
            data-ai-criteria-loading-step
            aria-live="polite"
            class="truncate text-small text-text-primary"
          >
            {{ sourceSteps[sourceStepIndex] }}
          </span>
          <span
            class="ml-auto shrink-0 text-tiny text-text-secondary tabular-nums"
            aria-hidden="true"
          >
            {{ sourceStepIndex + 1 }}/{{ sourceSteps.length }} · {{ sourceElapsedSeconds }} s
          </span>
        </div>
        <KProgress
          data-ai-criteria-loading-bar
          :value="sourceProgressValue"
          :max="100"
          :label="t('assignments.aiCriteriaUploading')"
        />
      </div>
      <p
        v-if="sourceError"
        role="alert"
        data-ai-criteria-upload-error
        class="text-tiny text-status-danger"
      >
        {{ sourceError }}
      </p>
      <p
        v-if="sourceDraftStatus === 'success'"
        role="status"
        data-ai-criteria-draft
        class="text-tiny text-status-warning"
      >
        {{ t('assignments.aiCriteriaDraft') }}
      </p>
      <p
        v-if="sourceDraftStatus === 'unreliable' && !sourceError"
        role="alert"
        data-ai-criteria-unreliable
        class="text-tiny text-status-danger"
      >
        {{ t('assignments.aiCriteriaUnreliable') }}
      </p>
    </div>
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
    <div class="flex justify-end gap-2.5 pt-2">
      <KButton kind="ghost" @click="emit('cancel')">{{ t('common.cancel') }}</KButton>
      <KButton type="submit" :disabled="pending || sourceUploading || (!isEdit && classesLoading)">
        {{ isEdit ? t('assignments.saveChanges') : t('teacher.createAssignment') }}
      </KButton>
    </div>
  </form>
</template>
