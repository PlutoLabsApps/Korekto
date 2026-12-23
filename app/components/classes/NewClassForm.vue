<script setup lang="ts">
import { Plus } from '@lucide/vue'
import {
  CLASS_NAME_MAX_LENGTH,
  SCHOOL_YEAR_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  createClassSchema,
} from '#shared/utils/classes'
import type { FieldErrors } from '~/composables/useApiError'
import type { ApiClassDetail, ApiClassSummary } from '../../types/korekto'
import {
  buildSchoolYearSuggestionOptions,
  buildSubjectSuggestionOptions,
} from './classSuggestionOptions'
import KButton from '../ui/KButton.vue'
import KField from '../ui/KField.vue'
import KHint from '../ui/KHint.vue'
import KSelect from '../ui/KSelect.vue'

const props = withDefaults(
  defineProps<{
    mobile?: boolean
  }>(),
  { mobile: false },
)

const emit = defineEmits<{
  cancel: []
  created: [value: ApiClassDetail]
}>()

const baseId = `new-class-${useId()}`
const name = ref('')
const subject = ref('')
const schoolYear = ref('')
const fieldErrors = ref<FieldErrors>({})
const formError = ref<string | null>(null)
const pending = ref(false)

const { data: classesData } = useFetch<{ classes: ApiClassSummary[] }>('/api/classes', {
  key: 'classes-list',
})

const subjectOptions = computed(() => buildSubjectSuggestionOptions(classesData.value?.classes))
const schoolYearOptions = computed(() =>
  buildSchoolYearSuggestionOptions(classesData.value?.classes),
)

const { t } = useI18n()
const { fromZodError, fromFetchError } = useApiError()

async function createClass() {
  formError.value = null
  const result = createClassSchema.safeParse({
    name: name.value,
    subject: subject.value,
    schoolYear: schoolYear.value.trim() ? schoolYear.value : undefined,
  })
  if (!result.success) {
    fieldErrors.value = fromZodError(result.error)
    return
  }

  fieldErrors.value = {}
  pending.value = true
  try {
    const { class: created } = await $fetch<{ class: ApiClassDetail }>('/api/classes', {
      method: 'POST',
      body: result.data,
    })
    emit('created', created)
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
  <form
    data-new-class-form
    :class="props.mobile ? 'min-h-0 flex-1' : 'gap-4'"
    class="flex flex-col"
    @submit.prevent="createClass"
  >
    <div :class="props.mobile ? 'flex-1 gap-4 px-5 pt-2' : 'gap-4'" class="flex flex-col">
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
        :maxlength="CLASS_NAME_MAX_LENGTH"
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
      <KHint>{{ t('classes.createHint') }}</KHint>
    </div>
    <div
      v-if="props.mobile"
      class="border-t border-border-default bg-surface-primary px-4 pt-3 pb-[calc(10px+env(safe-area-inset-bottom))]"
    >
      <KButton type="submit" size="lg" block data-mobile-create-class :disabled="pending">
        <template #leading>
          <Plus :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('classes.createSubmit') }}
      </KButton>
    </div>
    <div v-else class="flex justify-end gap-2.5 pt-2">
      <KButton kind="ghost" :disabled="pending" @click="emit('cancel')">
        {{ t('common.cancel') }}
      </KButton>
      <KButton type="submit" :disabled="pending">
        <template #leading>
          <Plus :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('classes.createSubmit') }}
      </KButton>
    </div>
  </form>
</template>
