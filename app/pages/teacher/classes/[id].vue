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
const teachers = computed(() => classInfo.value?.teachers ?? [])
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

const inviteOpen = ref(false)
const requestUrl = useRequestURL()
const inviteLink = computed(
  () => `${requestUrl.origin}/join?code=${encodeURIComponent(classInfo.value?.joinCode ?? '')}`,
)
const inviteShareText = computed(() => `${t('classes.inviteDialogText')}\n${inviteLink.value}`)
const inviteMailto = computed(
  () =>
    `mailto:?subject=${encodeURIComponent(t('classes.inviteShareSubject'))}&body=${encodeURIComponent(inviteShareText.value)}`,
)
const inviteCopied = ref(false)
let inviteCopiedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(inviteCopiedTimer))

async function copyInviteText() {
  try {
    await navigator.clipboard.writeText(inviteShareText.value)
    inviteCopied.value = true
    clearTimeout(inviteCopiedTimer)
    inviteCopiedTimer = setTimeout(() => {
      inviteCopied.value = false
    }, 2_000)
  } catch {
    inviteCopied.value = false
  }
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

async function onPendingLinked() {
  await Promise.all([refreshMembers(), refreshClass()])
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
          </div>
        </section>
        <section class="flex flex-col gap-3" aria-labelledby="class-teachers-title">
          <AppSectionHeader id="class-teachers-title" :title="t('classes.teachers')" />
          <ul
            data-class-teachers
            class="divide-y divide-border-default rounded-lg border border-border-default bg-surface-primary"
          >
            <li
              v-for="teacher in teachers"
              :key="teacher.id"
              data-class-teacher
              class="flex flex-col gap-0.5 p-3"
            >
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-small font-medium text-text-primary">{{ teacher.name }}</span>
                <span
                  v-if="teacher.isOwner"
                  class="rounded-full bg-surface-tertiary px-2 py-0.5 text-tiny text-text-secondary"
                >
                  {{ t('classes.owner') }}
                </span>
              </div>
              <span class="text-tiny break-all text-text-secondary">{{ teacher.email }}</span>
            </li>
          </ul>
        </section>
        <ClassInviteCard :code="classInfo.joinCode" />
      </aside>

      <div class="flex min-w-0 flex-1 flex-col gap-4 lg:gap-6">
        <section class="flex flex-col gap-3" aria-labelledby="class-students-title">
          <AppSectionHeader id="class-students-title" :title="t('classes.students')">
            <KButton kind="secondary" size="sm" data-invite-jump @click="inviteOpen = true">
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

    <KDialog :open="inviteOpen" :title="t('classes.inviteStudent')" @close="inviteOpen = false">
      <div
        data-invite-preview
        class="flex flex-col gap-2 rounded-lg border border-border-strong bg-surface-tertiary p-4 select-text"
      >
        <p class="text-small text-text-primary">{{ t('classes.inviteDialogText') }}</p>
        <a
          :href="inviteLink"
          target="_blank"
          rel="noopener noreferrer"
          data-invite-link
          class="text-small font-medium break-all text-text-primary underline"
        >
          {{ inviteLink }}
        </a>
      </div>
      <div class="flex flex-wrap gap-2">
        <a
          :href="inviteMailto"
          data-invite-email
          class="inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-border-strong bg-surface-primary px-3 text-small font-medium text-text-primary"
        >
          {{ t('classes.inviteShareEmail') }}
        </a>
        <KButton kind="secondary" size="sm" data-invite-copy-text @click="copyInviteText">
          {{ t('classes.inviteCopyText') }}
        </KButton>
      </div>
      <p v-if="inviteCopied" role="status" class="text-tiny text-status-success">
        {{ t('classes.copied') }}
      </p>
    </KDialog>

    <EditClassDialog
      v-if="classInfo"
      :open="editOpen"
      :class-id="classId"
      :class-info="classInfo"
      @close="editOpen = false"
      @saved="onClassEdited"
    />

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
