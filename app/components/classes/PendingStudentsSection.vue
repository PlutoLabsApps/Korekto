<script setup lang="ts">
import { createPendingStudentSchema, linkPendingStudentSchema } from '#shared/utils/classes'
import { NAME_MAX_LENGTH } from '#shared/utils/auth'
import type { FieldErrors } from '~/composables/useApiError'
import type { ApiPendingStudent } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KDialog from '../ui/KDialog.vue'
import KField from '../ui/KField.vue'

const props = defineProps<{
  classId: string
}>()

const emit = defineEmits<{
  linked: []
}>()

const { t } = useI18n()
const { fromZodError, fromFetchError } = useApiError()

const {
  data: pendingData,
  error: pendingError,
  refresh: refreshPending,
} = useFetch<{ pendingStudents: ApiPendingStudent[] }>(
  computed(() => `/api/classes/${props.classId}/pending-students`),
  { key: `pending-students-${props.classId}` },
)

const pendingStudents = computed(() => pendingData.value?.pendingStudents ?? [])
const pendingErrorMessage = computed(() =>
  pendingError.value ? fromFetchError(pendingError.value).formError : null,
)

const createName = ref('')
const createFieldErrors = ref<FieldErrors>({})
const createFormError = ref<string | null>(null)
const createPending = ref(false)
const successMessage = ref<string | null>(null)

async function createPendingStudent() {
  createFormError.value = null
  const result = createPendingStudentSchema.safeParse({ name: createName.value })
  if (!result.success) {
    createFieldErrors.value = fromZodError(result.error)
    return
  }
  createFieldErrors.value = {}
  createPending.value = true
  try {
    await $fetch(`/api/classes/${props.classId}/pending-students`, {
      method: 'POST',
      body: result.data,
    })
    createName.value = ''
    successMessage.value = t('classes.pendingCreatedSuccess')
    await refreshPending()
  } catch (error) {
    const parsed = fromFetchError(error)
    createFormError.value = parsed.formError
    createFieldErrors.value = parsed.fieldErrors
  } finally {
    createPending.value = false
  }
}

const linkTarget = ref<ApiPendingStudent | null>(null)
const linkStudentId = ref('')
const linkConfirm = ref(false)
const linkFieldErrors = ref<FieldErrors>({})
const linkFormError = ref<string | null>(null)
const linkPending = ref(false)

function openLink(target: ApiPendingStudent) {
  linkTarget.value = target
  linkStudentId.value = ''
  linkConfirm.value = false
  linkFieldErrors.value = {}
  linkFormError.value = null
}

function closeLink() {
  linkTarget.value = null
  linkStudentId.value = ''
  linkConfirm.value = false
  linkFieldErrors.value = {}
  linkFormError.value = null
}

async function confirmLink() {
  const target = linkTarget.value
  if (!target) return
  linkFormError.value = null
  const result = linkPendingStudentSchema.safeParse({
    studentId: linkStudentId.value,
    confirm: linkConfirm.value,
  })
  if (!result.success) {
    linkFieldErrors.value = fromZodError(result.error)
    return
  }
  linkFieldErrors.value = {}
  linkPending.value = true
  try {
    await $fetch(`/api/classes/${props.classId}/pending-students/${target.id}/link`, {
      method: 'POST',
      body: result.data,
    })
    closeLink()
    successMessage.value = t('classes.pendingLinkSuccess')
    await refreshPending()
    emit('linked')
  } catch (error) {
    linkFormError.value = fromFetchError(error).formError
  } finally {
    linkPending.value = false
  }
}

const removeTarget = ref<ApiPendingStudent | null>(null)
const removePending = ref(false)
const removeError = ref<string | null>(null)

function openRemove(target: ApiPendingStudent) {
  removeTarget.value = target
  removeError.value = null
}

function closeRemove() {
  removeTarget.value = null
  removeError.value = null
}

async function confirmRemove() {
  const target = removeTarget.value
  if (!target) return
  removePending.value = true
  removeError.value = null
  try {
    await $fetch(`/api/classes/${props.classId}/pending-students/${target.id}`, {
      method: 'DELETE',
    })
    closeRemove()
    await refreshPending()
  } catch (error) {
    removeError.value = fromFetchError(error).formError
  } finally {
    removePending.value = false
  }
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-lg border border-border-default bg-surface-primary p-4 lg:p-5"
    aria-labelledby="pending-students-title"
  >
    <div class="flex flex-col gap-1.5">
      <h2 id="pending-students-title" class="text-h2 text-text-primary">
        {{ t('classes.pendingStudents') }}
      </h2>
      <p class="text-small text-text-secondary">{{ t('classes.pendingStudentsHint') }}</p>
    </div>

    <p
      v-if="successMessage"
      role="status"
      data-pending-success
      class="rounded-md bg-status-success-bg px-3 py-2 text-small text-status-success"
    >
      {{ successMessage }}
    </p>

    <form class="flex flex-col gap-3" @submit.prevent="createPendingStudent">
      <p
        v-if="createFormError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ createFormError }}
      </p>
      <KField
        v-model="createName"
        :label="t('classes.pendingStudentName')"
        :error="createFieldErrors.name"
        :maxlength="NAME_MAX_LENGTH"
        data-pending-create-name
      />
      <KButton
        type="submit"
        kind="secondary"
        size="sm"
        data-pending-create-submit
        :disabled="createPending"
      >
        {{ t('classes.pendingAddSubmit') }}
      </KButton>
    </form>

    <p
      v-if="pendingErrorMessage"
      role="alert"
      data-pending-error
      class="text-small text-status-danger"
    >
      {{ pendingErrorMessage }}
    </p>
    <p
      v-else-if="pendingStudents.length === 0"
      data-pending-empty
      class="text-small text-text-secondary"
    >
      {{ t('classes.pendingStudentsEmpty') }}
    </p>
    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="entry in pendingStudents"
        :key="entry.id"
        class="flex flex-wrap items-center gap-2.5 rounded-lg border border-border-default bg-surface-primary px-3 py-2.5"
      >
        <KAvatar :initials="initials(entry.name)" size="sm" />
        <span class="min-w-0 flex-1 truncate text-body font-medium text-text-primary">
          {{ entry.name }}
        </span>
        <KChip tone="warning">{{ t('classes.pendingStudentStatus') }}</KChip>
        <KButton
          kind="secondary"
          size="sm"
          data-link-pending
          :data-pending-id="entry.id"
          @click="openLink(entry)"
        >
          {{ t('classes.pendingLink') }}
        </KButton>
        <KButton
          kind="ghost"
          size="sm"
          data-remove-pending
          :data-pending-id="entry.id"
          @click="openRemove(entry)"
        >
          {{ t('classes.pendingRemove') }}
        </KButton>
      </li>
    </ul>

    <KDialog
      v-if="linkTarget"
      :open="true"
      :title="t('classes.pendingLinkConfirm', { name: linkTarget.name })"
      @close="closeLink"
    >
      <form class="flex flex-col gap-4" @submit.prevent="confirmLink">
        <p class="text-small">{{ t('classes.pendingLinkConfirmHint') }}</p>
        <p
          v-if="linkFormError"
          role="alert"
          class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
        >
          {{ linkFormError }}
        </p>
        <KField
          v-model="linkStudentId"
          :label="t('classes.pendingLinkStudentId')"
          :error="linkFieldErrors.studentId"
          data-link-student-id
        />
        <label class="flex items-start gap-2.5 text-small text-text-primary">
          <input
            v-model="linkConfirm"
            type="checkbox"
            class="mt-0.5 size-4 shrink-0 accent-current"
            data-link-confirm
          />
          <span>{{ t('classes.pendingLinkConfirmation') }}</span>
        </label>
        <p v-if="linkFieldErrors.confirm" role="alert" class="text-small text-status-danger">
          {{ linkFieldErrors.confirm }}
        </p>
        <div class="flex justify-end gap-2.5 pt-2">
          <KButton kind="ghost" :disabled="linkPending" @click="closeLink">
            {{ t('common.cancel') }}
          </KButton>
          <KButton type="submit" data-link-confirm-submit :disabled="linkPending">
            {{ t('classes.pendingLinkSubmit') }}
          </KButton>
        </div>
      </form>
    </KDialog>

    <KDialog
      v-if="removeTarget"
      :open="true"
      :title="t('classes.pendingRemoveConfirm', { name: removeTarget.name })"
      @close="closeRemove"
    >
      <p class="text-small">{{ t('classes.pendingRemoveConfirmHint') }}</p>
      <p
        v-if="removeError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ removeError }}
      </p>
      <template #footer>
        <KButton kind="ghost" @click="closeRemove">{{ t('common.cancel') }}</KButton>
        <KButton
          data-pending-remove-confirm-submit
          :disabled="removePending"
          @click="confirmRemove"
        >
          {{ t('classes.pendingRemoveSubmit') }}
        </KButton>
      </template>
    </KDialog>
  </section>
</template>
