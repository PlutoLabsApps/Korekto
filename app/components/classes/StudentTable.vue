<script setup lang="ts">
import { UserMinus } from '@lucide/vue'
import type { ApiClassMember } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'
import KButton from '../ui/KButton.vue'
import KChip from '../ui/KChip.vue'
import KIconButton from '../ui/KIconButton.vue'

const props = defineProps<{
  members: ApiClassMember[]
}>()

const emit = defineEmits<{
  remove: [member: ApiClassMember]
}>()

const { t, locale } = useI18n()

const showAll = ref(false)
const visibleMembers = computed(() => (showAll.value ? props.members : props.members.slice(0, 4)))
const canExpand = computed(() => props.members.length > 4)
const expandLabel = computed(() =>
  showAll.value ? t('classes.showLess') : t('classes.allStudents', { count: props.members.length }),
)

const avatarUrls = ref<Record<string, string>>({})
const avatarUrlCache = new Map<string, string>()
const failedAvatarUrls = new Set<string>()

async function loadAvatarUrls(members: ApiClassMember[]) {
  const targets = members.filter(
    (member) => !avatarUrlCache.has(member.studentId) && !avatarUrls.value[member.studentId],
  )
  if (targets.length === 0) return
  const results = await Promise.allSettled(
    targets.map(async (member) => {
      const { user } = await $fetch<{ user: { avatarUrl: string | null } }>(
        `/api/users/${member.studentId}`,
      )
      return { studentId: member.studentId, avatarUrl: user.avatarUrl }
    }),
  )
  results.forEach((result, index) => {
    const target = targets[index]
    if (!target || result.status !== 'fulfilled') return
    if (!result.value.avatarUrl || failedAvatarUrls.has(result.value.avatarUrl)) return
    avatarUrlCache.set(target.studentId, result.value.avatarUrl)
    avatarUrls.value[target.studentId] = result.value.avatarUrl
  })
}

watch(
  visibleMembers,
  (members) => {
    if (members.length > 0) {
      void loadAvatarUrls(members)
    }
  },
  { immediate: true },
)

function onAvatarError(studentId: string) {
  const url = avatarUrls.value[studentId]
  if (url) {
    failedAvatarUrls.add(url)
  }
  const { [studentId]: _removed, ...remainingAvatars } = avatarUrls.value
  avatarUrls.value = remainingAvatars
  avatarUrlCache.delete(studentId)
  const member = props.members.find((entry) => entry.studentId === studentId)
  if (member) {
    void loadAvatarUrls([member])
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

function joinedLabel(joinedAt: string): string {
  return new Date(joinedAt).toLocaleDateString(locale.value)
}
</script>

<template>
  <div
    class="hidden overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:block"
  >
    <table class="w-full border-collapse text-left">
      <thead>
        <tr class="h-11 border-b border-border-default text-xs font-medium text-text-tertiary">
          <th scope="col" class="px-5">{{ t('fields.name') }}</th>
          <th scope="col" class="px-2">{{ t('fields.email') }}</th>
          <th scope="col" class="w-[110px] px-2">{{ t('classes.columnStatus') }}</th>
          <th scope="col" class="w-[130px] px-2">{{ t('classes.columnJoined') }}</th>
          <th scope="col" class="w-[100px] px-5 text-right">{{ t('classes.columnActions') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="member in visibleMembers"
          :key="member.id"
          class="h-14 border-b border-border-default last:border-b-0"
          :class="member.status === 'removed' && 'opacity-60'"
        >
          <th scope="row" class="px-5 font-medium">
            <span class="flex items-center gap-2.5">
              <img
                v-if="avatarUrls[member.studentId]"
                :src="avatarUrls[member.studentId] ?? ''"
                :alt="member.name"
                class="size-6.5 shrink-0 rounded-full object-cover"
                data-member-avatar
                @error="onAvatarError(member.studentId)"
              />
              <KAvatar v-else :initials="initials(member.name)" size="sm" />
              <NuxtLink :to="`/profile/${member.studentId}`" class="text-body">
                {{ member.name }}
              </NuxtLink>
            </span>
          </th>
          <td class="px-2 text-small">{{ member.email }}</td>
          <td class="px-2">
            <KChip :tone="member.status === 'active' ? 'success' : 'default'">
              {{
                member.status === 'active' ? t('classes.memberActive') : t('classes.memberRemoved')
              }}
            </KChip>
          </td>
          <td class="px-2 text-small">{{ joinedLabel(member.joinedAt) }}</td>
          <td class="px-5 text-right">
            <KButton
              v-if="member.status === 'active'"
              kind="ghost"
              size="sm"
              :data-remove-member="member.id"
              @click="emit('remove', member)"
            >
              {{ t('classes.removeMember') }}
            </KButton>
          </td>
        </tr>
      </tbody>
      <tfoot v-if="canExpand">
        <tr class="h-11 border-t border-border-default">
          <td colspan="5" class="text-center">
            <button
              type="button"
              class="min-h-11 w-full px-5 text-small"
              @click="showAll = !showAll"
            >
              {{ expandLabel }}
            </button>
          </td>
        </tr>
      </tfoot>
    </table>
  </div>

  <div class="overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:hidden">
    <ul data-mobile-members>
      <li
        v-for="member in visibleMembers"
        :key="member.id"
        class="flex min-h-[52px] items-center gap-2.5 border-b border-border-default px-3.5 last:border-b-0"
        :class="member.status === 'removed' && 'opacity-60'"
      >
        <img
          v-if="avatarUrls[member.studentId]"
          :src="avatarUrls[member.studentId] ?? ''"
          :alt="member.name"
          class="size-6.5 shrink-0 rounded-full object-cover"
          data-member-avatar
          @error="onAvatarError(member.studentId)"
        />
        <KAvatar v-else :initials="initials(member.name)" size="sm" />
        <NuxtLink
          :to="`/profile/${member.studentId}`"
          class="min-w-0 flex-1 truncate text-body font-medium"
        >
          {{ member.name }}
        </NuxtLink>
        <KChip :tone="member.status === 'active' ? 'success' : 'default'">
          {{ member.status === 'active' ? t('classes.memberActive') : t('classes.memberRemoved') }}
        </KChip>
        <KIconButton
          v-if="member.status === 'active'"
          :label="t('classes.removeMember')"
          size="sm"
          :data-remove-member="member.id"
          @click="emit('remove', member)"
        >
          <UserMinus :size="16" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </li>
    </ul>
    <button
      v-if="canExpand"
      type="button"
      class="min-h-10 w-full border-t border-border-default px-3.5 text-center text-small"
      @click="showAll = !showAll"
    >
      {{ expandLabel }}
    </button>
  </div>
</template>
