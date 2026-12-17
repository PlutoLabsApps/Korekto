<script setup lang="ts">
import { NuxtLink } from '#components'
import type { StudentResult } from '../../types/korekto'
import KChip from '../ui/KChip.vue'

const props = defineProps<{
  results: StudentResult[]
  mobileLinks: Partial<Record<string, string>>
}>()

const mobileResults = computed(() => props.results.slice(1, 4))

const { t } = useI18n()
</script>

<template>
  <div>
    <div
      class="hidden overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:block"
    >
      <table class="w-full table-fixed border-collapse text-left">
        <caption class="sr-only">
          {{
            t('student.allResults')
          }}
        </caption>
        <colgroup>
          <col />
          <col class="w-[120px]" />
          <col class="w-[80px]" />
          <col class="w-[140px]" />
        </colgroup>
        <thead>
          <tr class="h-11 border-b border-border-default text-xs font-medium text-text-tertiary">
            <th scope="col" class="pr-2 pl-5 font-medium">{{ t('student.columns.assignment') }}</th>
            <th scope="col" class="px-2 font-medium">{{ t('student.columns.subject') }}</th>
            <th scope="col" class="px-2 font-medium">{{ t('student.columns.points') }}</th>
            <th scope="col" class="pr-5 pl-2 font-medium">{{ t('student.columns.status') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="result in results"
            :key="result.id"
            :data-result-id="result.id"
            class="h-14 border-b border-border-default last:border-b-0"
            :class="{ relative: result.to }"
          >
            <th scope="row" class="min-w-0 pr-2 pl-5 font-normal">
              <NuxtLink
                v-if="result.to"
                :to="result.to"
                class="block truncate text-body font-medium after:absolute after:inset-0 after:content-['']"
              >
                {{ result.title }}
              </NuxtLink>
              <span v-else class="block truncate text-body font-medium">{{ result.title }}</span>
              <time class="block text-tiny font-normal">{{ result.date }}</time>
            </th>
            <td class="px-2 text-small">{{ result.subject }}</td>
            <td class="px-2 text-body font-medium whitespace-nowrap">
              {{ result.points }} / {{ result.maxPoints }}
            </td>
            <td class="pr-5 pl-2">
              <KChip :tone="result.tone">{{ result.statusLabel }}</KChip>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <ul
      data-mobile-results
      class="overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:hidden"
    >
      <li
        v-for="result in mobileResults"
        :key="result.id"
        :data-result-id="result.id"
        class="flex h-16 items-center gap-3 border-b border-border-default px-4 last:border-b-0"
      >
        <div class="min-w-0 flex-1">
          <NuxtLink
            v-if="mobileLinks[result.id]"
            :to="mobileLinks[result.id]"
            class="block truncate text-body font-medium"
          >
            {{ result.title }}
          </NuxtLink>
          <span v-else class="block truncate text-body font-medium">{{ result.title }}</span>
          <time class="block text-tiny">{{ result.date }}</time>
        </div>
        <div class="flex shrink-0 flex-col items-end gap-1">
          <span class="text-small font-semibold whitespace-nowrap text-text-primary">
            {{ result.points }} / {{ result.maxPoints }}
          </span>
          <KChip :tone="result.tone">{{ result.statusLabel }}</KChip>
        </div>
      </li>
    </ul>
  </div>
</template>
