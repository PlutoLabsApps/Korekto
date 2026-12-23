<script setup lang="ts">
import {
  SCHOOL_YEAR_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  updateClassSchema,
} from '#shared/utils/classes'
import type { FieldErrors } from '~/composables/useApiError'
import type { ApiClassDetail, ApiClassSummary } from '../../types/korekto'
import {
  buildSchoolYearSuggestionOptions,
  buildSubjectSuggestionOptions,
} from './classSuggestionOptions'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KField from '../ui/KField.vue'
import KSelect from '../ui/KSelect.vue'
import KSwitch from '../ui/KSwitch.vue'

const props = defineProps<{
  open: boolean
  classId: string
  classInfo: ApiClassDetail
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const baseId = `edit-class-${useId()}`
const name = ref(props.classInfo.name)
const subject = ref(props.classInfo.subject)
const schoolYear = ref(props.classInfo.schoolYear ?? '')
const joinCodeEnabled = ref(props.classInfo.joinCodeEnabled)
const fieldErrors = ref<FieldErrors>({})
const formError = ref<string | null>(null)
const pending = ref(false)

const { data: classesData, execute: fetchClassSuggestions } = useFetch<{
  classes: ApiClassSummary[]
}>('/api/classes', {
  key: 'classes-list',
  immediate: false,
})

const subjectOptions = computed(() =>
  buildSubjectSuggestionOptions(classesData.value?.classes, props.classInfo.subject),
)
const schoolYearOptions = computed(() =>
  buildSchoolYearSuggestionOptions(classesData.value?.classes, props.classInfo.schoolYear),
)

watch(
  () => props.open,
  (open) => {
    if (open) void fetchClassSuggestions()
  },
  { immediate: true },
)

const { t } = useI18n()
const { fromZodError, fromFetchError } = useApiError()

watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = props.classInfo.name
    subject.value = props.classInfo.subject
    schoolYear.value = props.classInfo.schoolYear ?? ''
    joinCodeEnabled.value = props.classInfo.joinCodeEnabled
    fieldErrors.value = {}
    formError.value = null
  },
)

async function submit() {
  formError.value = null
  const result = updateClassSchema.safeParse({
    name: name.value,
    subject: subject.value,
    schoolYear: schoolYear.value === '' ? null : schoolYear.value,
    joinCodeEnabled: joinCodeEnabled.value,
  })
  if (!result.success) {
    fieldErrors.value = fromZodError(result.error)
    return
  }

  fieldErrors.value = {}
  pending.value = true
  try {
    await $fetch(`/api/classes/${props.classId}`, { method: 'PATCH', body: result.data })
    emit('saved')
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
  <KDialog :open="props.open" :title="t('classes.edit')" @close="emit('close')">
    <form class="flex flex-col gap-4" @submit.prevent="submit">
      <p
        v-if="formError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ formError }}
      </p>
      <KField
        :id="`${baseId}-name`"
        v-model="name"
        :label="t('classes.name')"
        :error="fieldErrors.name"
        required
      />
      <div class="grid grid-cols-2 gap-3">
        <KSelect
          :id="`${baseId}-subject`"
          v-model="subject"
          free-text
          :options="subjectOptions"
          :label="t('classes.subject')"
          :error="fieldErrors.subject"
          :maxlength="SUBJECT_MAX_LENGTH"
        />
        <KSelect
          :id="`${baseId}-year`"
          v-model="schoolYear"
          free-text
          :options="schoolYearOptions"
          :label="t('classes.schoolYear')"
          :error="fieldErrors.schoolYear"
          :maxlength="SCHOOL_YEAR_MAX_LENGTH"
        />
      </div>
      <KSwitch
        v-model="joinCodeEnabled"
        :disabled="pending"
        data-toggle-join-code
        :label="t('classes.codeToggleLabel')"
      />
      <div class="flex justify-end gap-2.5 pt-2">
        <KButton kind="ghost" :disabled="pending" @click="emit('close')">
          {{ t('common.cancel') }}
        </KButton>
        <KButton type="submit" :disabled="pending">{{ t('classes.editSave') }}</KButton>
      </div>
    </form>
  </KDialog>
</template>
