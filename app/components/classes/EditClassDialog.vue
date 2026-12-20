<script setup lang="ts">
import { updateClassSchema } from '#shared/utils/classes'
import type { FieldErrors } from '~/composables/useApiError'
import type { ApiClassDetail } from '../../types/korekto'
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

const subjectOptions = computed(() => {
  const options = ['Matematika', 'Český jazyk']
  if (subject.value && !options.includes(subject.value)) options.push(subject.value)
  return options
})

const schoolYearOptions = computed(() => {
  const options = ['2024/25', '2025/26']
  if (schoolYear.value && !options.includes(schoolYear.value)) options.push(schoolYear.value)
  return options
})

function subjectLabel(value: string): string {
  if (value === 'Matematika') return t('classes.subjectMath')
  if (value === 'Český jazyk') return t('classes.subjectCzech')
  return value
}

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
        <KSelect :id="`${baseId}-subject`" v-model="subject" :label="t('classes.subject')">
          <option v-for="option in subjectOptions" :key="option" :value="option">
            {{ subjectLabel(option) }}
          </option>
        </KSelect>
        <KSelect :id="`${baseId}-year`" v-model="schoolYear" :label="t('classes.schoolYear')">
          <option value="">{{ t('classes.schoolYearNone') }}</option>
          <option v-for="option in schoolYearOptions" :key="option" :value="option">
            {{ option }}
          </option>
        </KSelect>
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
