<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import type { ApiClassDetail, ApiClassMember, ClassAssignment } from '../../../types/korekto'
import type { AssignmentDto } from '~/composables/useAssignments'
import { useAssignmentPresentation } from '../../../composables/useAssignments'
import AppShell from '../../../components/app/AppShell.vue'
import AppSectionHeader from '../../../components/app/AppSectionHeader.vue'
import ClassAssignmentList from '../../../components/classes/ClassAssignmentList.vue'
import ClassInviteCard from '../../../components/classes/ClassInviteCard.vue'
import EditClassDialog from '../../../components/classes/EditClassDialog.vue'
import PendingStudentsSection from '../../../components/classes/PendingStudentsSection.vue'
import StudentTable from '../../../components/classes/StudentTable.vue'
import KButton from '../../../components/ui/KButton.vue'
import KDialog from '../../../components/ui/KDialog.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t } = useI18n()
const { user } = useUserSession()
const route = useRoute()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')

const { fromFetchError } = useApiError()

const classId = computed(() => String(route.params.id ?? ''))

const { dueLabel, statusChip, formatDueDate } = useAssignmentPresentation()
const classUrl = computed(() => `/api/classes/${classId.value}`)

const {
  data: classData,
  error: classError,
  pending: classPending,
  refresh: refreshClass,
} = useFetch<{ class: ApiClassDetail & { studentCount: number } }>(classUrl, {
  key: `class-detail-${classId.value}`,
})

const {
  data: membersData,
  error: membersError,
  refresh: refreshMembers,
} = useFetch<{ members: ApiClassMember[] }>(
  computed(() => `/api/classes/${classId.value}/members`),
  { key: `class-detail-members-${classId.value}` },
)

const {
  data: assignmentsData,
  error: assignmentsError,
  pending: assignmentsPending,
} = useFetch<{ assignments: AssignmentDto[] }>(
  computed(() => `/api/classes/${classId.value}/assignments`),
  { key: `class-detail-assignments-${classId.value}` },
)

const classInfo = computed(() => classData.value?.class ?? null)
const members = computed(() => membersData.value?.members ?? [])
const classAssignments = computed<ClassAssignment[]>(() => {
  return (assignmentsData.value?.assignments ?? []).map((assignment) => ({
    id: assignment.id,
    title: assignment.title,
    submitted: assignment.submittedCount,
    total: classInfo.value?.studentCount ?? 0,
    dateLabel: formatDueDate(assignment.dueAt) ?? dueLabel(assignment.dueAt),
    statusLabel: dueLabel(assignment.dueAt),
    tone: statusChip(assignment.dueAt).tone,
    to: `/teacher/assignments/${assignment.id}`,
  }))
})
const assignmentsErrorMessage = computed(() =>
  assignmentsError.value ? fromFetchError(assignmentsError.value).formError : null,
)
const classErrorMessage = computed(() =>
  classError.value ? fromFetchError(classError.value).formError : null,
)
const membersErrorMessage = computed(() =>
  membersError.value ? fromFetchError(membersError.value).formError : null,
)

function focusInviteCard() {
  const card = document.querySelector<HTMLElement>('[data-invite-card]')
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  card?.querySelector<HTMLElement>('button')?.focus()
}

const metaLabel = computed(() => {
  const current = classInfo.value
  if (!current) return ''
  const parts = [current.subject]
  if (current.schoolYear) {
    parts.push(t('classes.schoolYearMeta', { year: current.schoolYear }))
  }
  parts.push(t('classes.studentsCount', { count: current.studentCount }))
  return parts.join(' · ')
})

useHead({ title: () => classInfo.value?.name ?? t('classes.title') })

const editOpen = ref(false)

async function onClassEdited() {
  editOpen.value = false
  await refreshClass()
}

async function onInviteChanged() {
  await refreshClass()
}

async function onPendingLinked() {
  await Promise.all([refreshMembers(), refreshClass()])
}

const cancelOpen = ref(false)
const cancelPending = ref(false)
const cancelError = ref<string | null>(null)

function openCancel() {
  cancelError.value = null
  cancelOpen.value = true
}

async function confirmCancel() {
  cancelPending.value = true
  cancelError.value = null
  try {
    await $fetch(classUrl.value, { method: 'DELETE' })
    cancelOpen.value = false
    await navigateTo('/teacher/classes')
  } catch (error) {
    cancelError.value = fromFetchError(error).formError
  } finally {
    cancelPending.value = false
  }
}

const removingMember = ref<ApiClassMember | null>(null)
const removePending = ref(false)
const removeError = ref<string | null>(null)

function openRemove(member: ApiClassMember) {
  removeError.value = null
  removingMember.value = member
}

async function confirmRemove() {
  const member = removingMember.value
  if (!member) return
  removePending.value = true
  removeError.value = null
  try {
    await $fetch(`${classUrl.value}/members/${member.id}`, { method: 'DELETE' })
    removingMember.value = null
    await Promise.all([refreshMembers(), refreshClass()])
  } catch (error) {
    removeError.value = fromFetchError(error).formError
  } finally {
    removePending.value = false
  }
}
</script>

<template>
  <AppShell
    :role="shellRole"
    :title="classInfo?.name ?? t('classes.title')"
    :mobile-subtitle="metaLabel"
    back-to="/teacher/classes"
    :back-label="t('classes.backToClasses')"
    variant="class"
  >
    <h1 class="sr-only lg:hidden">{{ classInfo?.name }}</h1>
    <p
      v-if="classPending && !classInfo"
      data-class-loading
      class="px-4 pt-2 text-small text-text-secondary lg:px-8 lg:py-7"
    >
      {{ t('classes.loading') }}
    </p>
    <p
      v-else-if="classErrorMessage"
      role="alert"
      class="px-4 pt-2 text-small text-status-danger lg:px-8 lg:py-7"
    >
      {{ classErrorMessage }}
    </p>
    <div
      v-else-if="classInfo"
      class="flex flex-col gap-4 px-4 pt-1 pb-3 lg:flex-row lg:items-start lg:gap-6 lg:px-8 lg:py-7"
    >
      <aside class="flex w-full flex-col gap-4 lg:w-[360px] lg:shrink-0">
        <section
          class="hidden flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-5 lg:flex"
        >
          <h1 class="text-h2 text-text-primary">{{ classInfo.name }}</h1>
          <p class="text-small">{{ metaLabel }}</p>
          <div class="flex gap-2 pt-1.5">
            <KButton kind="secondary" size="sm" data-edit-class @click="editOpen = true">
              {{ t('classes.edit') }}
            </KButton>
            <KButton kind="ghost" size="sm" data-cancel-class @click="openCancel">
              {{ t('classes.cancel') }}
            </KButton>
          </div>
        </section>
        <ClassInviteCard
          :class-id="classId"
          :code="classInfo.joinCode"
          :enabled="classInfo.joinCodeEnabled"
          @changed="onInviteChanged"
        />
      </aside>

      <div class="flex min-w-0 flex-1 flex-col gap-4 lg:gap-6">
        <section class="flex flex-col gap-3" aria-labelledby="class-students-title">
          <AppSectionHeader id="class-students-title" :title="t('classes.students')">
            <KButton kind="secondary" size="sm" data-invite-jump @click="focusInviteCard">
              {{ t('classes.inviteStudent') }}
            </KButton>
          </AppSectionHeader>
          <p
            v-if="membersErrorMessage"
            role="alert"
            data-members-error
            class="text-small text-status-danger"
          >
            {{ membersErrorMessage }}
          </p>
          <p
            v-else-if="members.length === 0"
            data-members-empty
            class="text-small text-text-secondary"
          >
            {{ t('classes.membersEmpty') }}
          </p>
          <StudentTable v-else :members="members" @remove="openRemove" />
        </section>

        <PendingStudentsSection :class-id="classId" @linked="onPendingLinked" />

        <section class="flex flex-col gap-3" aria-labelledby="class-assignments-title">
          <AppSectionHeader
            id="class-assignments-title"
            :title="t('classes.assignmentsInSection')"
          />
          <p
            v-if="assignmentsPending"
            data-assignments-loading
            class="text-small text-text-secondary"
          >
            {{ t('classes.loading') }}
          </p>
          <p
            v-else-if="assignmentsErrorMessage"
            role="alert"
            data-assignments-error
            class="text-small text-status-danger"
          >
            {{ assignmentsErrorMessage }}
          </p>
          <p
            v-else-if="classAssignments.length === 0"
            data-assignments-empty
            class="text-small text-text-secondary"
          >
            {{ t('classes.assignmentsEmpty') }}
          </p>
          <ClassAssignmentList v-else :assignments="classAssignments" />
        </section>
      </div>
    </div>

    <EditClassDialog
      v-if="classInfo"
      :open="editOpen"
      :class-id="classId"
      :class-info="classInfo"
      @close="editOpen = false"
      @saved="onClassEdited"
    />

    <KDialog
      :open="cancelOpen"
      :title="t('classes.cancelConfirm', { name: classInfo?.name ?? '' })"
      @close="cancelOpen = false"
    >
      <p class="text-small">{{ t('classes.cancelConfirmHint') }}</p>
      <p
        v-if="cancelError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ cancelError }}
      </p>
      <template #footer>
        <KButton kind="ghost" @click="cancelOpen = false">{{ t('common.cancel') }}</KButton>
        <KButton :disabled="cancelPending" data-cancel-confirm-submit @click="confirmCancel">
          {{ t('classes.cancelConfirmSubmit') }}
        </KButton>
      </template>
    </KDialog>

    <KDialog
      :open="removingMember !== null"
      :title="t('classes.removeMemberConfirm', { name: removingMember?.name ?? '' })"
      @close="removingMember = null"
    >
      <p
        v-if="removeError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ removeError }}
      </p>
      <template #footer>
        <KButton kind="ghost" @click="removingMember = null">{{ t('common.cancel') }}</KButton>
        <KButton :disabled="removePending" data-remove-confirm-submit @click="confirmRemove">
          {{ t('classes.removeMember') }}
        </KButton>
      </template>
    </KDialog>
  </AppShell>
</template>
