<script setup lang="ts">
import { VISUAL_REVIEW_CHANGE_THRESHOLD } from '#shared/utils/visual-review'
import AppShell from '../../components/app/AppShell.vue'
import KButton from '../../components/ui/KButton.vue'
import KCard from '../../components/ui/KCard.vue'
import KChip from '../../components/ui/KChip.vue'
import KField from '../../components/ui/KField.vue'
import KSelect from '../../components/ui/KSelect.vue'

definePageMeta({ middleware: ['auth', 'role', 'visual-review'], role: 'teacher' })

const { t, locale } = useI18n()
type ViewMode = 'candidate' | 'baseline' | 'diff'
type DecisionKind = 'approved' | 'rejected' | 'needs_changes'

interface RunSummary {
  id: string
  label: string
  commitSha: string | null
  source: string
  createdAt: string
  screenshotCount: number
  approved: number
  rejected: number
  needsChanges: number
  unreviewed: number
}

interface ScreenshotDetail {
  id: string
  testId: string
  sha256: string | null
  sizeBytes: number | null
  width: number | null
  height: number | null
  createdAt: string
  latestDecision: {
    id: string
    decision: DecisionKind
    reason: string | null
    actorId: string | null
    actorName: string | null
    createdAt: string
  } | null
  baselineScreenshotId: string | null
  comparison: {
    id: string
    differingPixels: number
    diffRatio: number
    width: number
    height: number
    createdAt: string
  } | null
}

const runs = ref<RunSummary[]>([])
const selectedRunId = ref('')
const detail = ref<{ run: RunSummary; screenshots: ScreenshotDetail[] } | null>(null)
const disabled = ref(false)
const unavailable = ref(false)
const actionError = ref('')
const actionNotice = ref('')
const busy = ref<Record<string, boolean>>({})
const viewModes = ref<Record<string, ViewMode>>({})
const decisionReasons = ref<Record<string, string>>({})

const createOpen = ref(false)
const createLabel = ref('')
const createCommitSha = ref('')
const createSource = ref('manual')
const createScreenshots = ref<{ testId: string; objectKey: string }[]>([
  { testId: '', objectKey: '' },
])

useHead({ title: () => t('devVisualReview.title') })

const selectedRun = computed(() => runs.value.find((run) => run.id === selectedRunId.value) ?? null)
const changedCount = computed(
  () =>
    detail.value?.screenshots.filter(
      (screenshot) =>
        screenshot.comparison && screenshot.comparison.diffRatio > VISUAL_REVIEW_CHANGE_THRESHOLD,
    ).length ?? 0,
)

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function decisionTone(decision: DecisionKind): 'success' | 'danger' | 'warning' {
  if (decision === 'approved') return 'success'
  if (decision === 'rejected') return 'danger'
  return 'warning'
}

function decisionLabel(decision: DecisionKind): string {
  if (decision === 'approved') return t('devVisualReview.approved')
  if (decision === 'rejected') return t('devVisualReview.rejected')
  return t('devVisualReview.needsChanges')
}

function viewModeFor(screenshotId: string): ViewMode {
  return viewModes.value[screenshotId] ?? 'candidate'
}

function imageUrlFor(screenshot: ScreenshotDetail): string | null {
  const mode = viewModeFor(screenshot.id)
  if (mode === 'candidate') {
    return `/api/dev/visual-review/screenshots/${screenshot.id}/image`
  }
  if (mode === 'baseline') {
    return screenshot.baselineScreenshotId
      ? `/api/dev/visual-review/screenshots/${screenshot.baselineScreenshotId}/image`
      : null
  }
  return screenshot.comparison
    ? `/api/dev/visual-review/comparisons/${screenshot.comparison.id}/image`
    : null
}

async function loadRuns() {
  try {
    const response = await $fetch<{ runs: RunSummary[] }>('/api/dev/visual-review/runs')
    runs.value = response.runs
    if (selectedRunId.value && !runs.value.some((run) => run.id === selectedRunId.value)) {
      selectedRunId.value = ''
      detail.value = null
    }
    if (!selectedRunId.value && runs.value.length > 0) {
      await selectRun(runs.value[0]!.id)
    }
  } catch (error) {
    const status =
      (error as { statusCode?: number; status?: number })?.statusCode ??
      (error as { status?: number })?.status
    if (status === 404) disabled.value = true
    else unavailable.value = true
  }
}

async function selectRun(runId: string) {
  selectedRunId.value = runId
  detail.value = null
  try {
    const response = await $fetch<{ run: RunSummary; screenshots: ScreenshotDetail[] }>(
      `/api/dev/visual-review/runs/${runId}`,
    )
    detail.value = response
  } catch {
    unavailable.value = true
  }
}

async function submitDecision(screenshotId: string, decision: DecisionKind) {
  busy.value[screenshotId] = true
  actionError.value = ''
  try {
    await $fetch(`/api/dev/visual-review/screenshots/${screenshotId}/decision`, {
      method: 'POST',
      body: {
        decision,
        reason: decisionReasons.value[screenshotId] || undefined,
      },
    })
    decisionReasons.value[screenshotId] = ''
    actionNotice.value = t('devVisualReview.decisionRecorded')
    await Promise.all([loadRunsRefresh(), selectRun(selectedRunId.value)])
  } catch {
    actionError.value = t('devVisualReview.unavailable')
  } finally {
    busy.value[screenshotId] = false
  }
}

async function computeComparison(screenshotId: string) {
  busy.value[`compare:${screenshotId}`] = true
  actionError.value = ''
  try {
    await $fetch('/api/dev/visual-review/comparisons', {
      method: 'POST',
      body: { candidateScreenshotId: screenshotId },
    })
    actionNotice.value = t('devVisualReview.comparisonComputed')
    await selectRun(selectedRunId.value)
  } catch {
    actionError.value = t('devVisualReview.unavailable')
  } finally {
    busy.value[`compare:${screenshotId}`] = false
  }
}

async function loadRunsRefresh() {
  try {
    const response = await $fetch<{ runs: RunSummary[] }>('/api/dev/visual-review/runs')
    runs.value = response.runs
  } catch {
    unavailable.value = true
  }
}

async function deleteSelectedRun() {
  if (!selectedRunId.value) return
  if (!confirm(t('devVisualReview.deleteRun'))) return
  busy.value[`delete:${selectedRunId.value}`] = true
  try {
    await $fetch(`/api/dev/visual-review/runs/${selectedRunId.value}`, { method: 'DELETE' })
    actionNotice.value = t('devVisualReview.runDeleted')
    selectedRunId.value = ''
    detail.value = null
    await loadRunsRefresh()
  } catch {
    actionError.value = t('devVisualReview.unavailable')
  } finally {
    busy.value[`delete:${selectedRunId.value}`] = false
  }
}

async function submitCreateRun() {
  const screenshots = createScreenshots.value.filter((s) => s.testId.trim() && s.objectKey.trim())
  if (!createLabel.value.trim() || screenshots.length === 0) return
  busy.value.createRun = true
  actionError.value = ''
  try {
    const response = await $fetch<{ run: RunSummary }>('/api/dev/visual-review/runs', {
      method: 'POST',
      body: {
        label: createLabel.value,
        commitSha: createCommitSha.value || undefined,
        source: createSource.value,
        screenshots,
      },
    })
    createOpen.value = false
    createLabel.value = ''
    createCommitSha.value = ''
    createScreenshots.value = [{ testId: '', objectKey: '' }]
    actionNotice.value = t('devVisualReview.runCreated')
    selectedRunId.value = response.run.id
    await loadRunsRefresh()
    await selectRun(response.run.id)
  } catch {
    actionError.value = t('devVisualReview.unavailable')
  } finally {
    busy.value.createRun = false
  }
}

onMounted(loadRuns)
</script>

<template>
  <AppShell :role="'teacher'" :title="t('devVisualReview.title')">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 lg:px-8">
      <div>
        <h1 class="text-h1 font-semibold text-text-primary">{{ t('devVisualReview.title') }}</h1>
        <p class="mt-1 text-body text-text-secondary">{{ t('devVisualReview.subtitle') }}</p>
      </div>

      <div v-if="disabled" class="rounded-lg border border-border-default bg-surface-primary p-5">
        <p class="text-body text-text-primary">{{ t('devVisualReview.disabled') }}</p>
      </div>

      <div
        v-else-if="unavailable && !detail"
        class="rounded-lg border border-border-default bg-surface-primary p-5"
      >
        <p class="text-body text-text-primary">{{ t('devVisualReview.unavailable') }}</p>
      </div>

      <template v-else>
        <div
          v-if="actionError"
          class="rounded-lg border border-status-danger bg-status-danger-bg px-4 py-3 text-body text-status-danger"
        >
          {{ actionError }}
        </div>
        <div
          v-if="actionNotice"
          class="rounded-lg border border-status-success bg-status-success-bg px-4 py-3 text-body text-status-success"
        >
          {{ actionNotice }}
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <KButton kind="secondary" @click="createOpen = !createOpen">
            {{ t('devVisualReview.createRun') }}
          </KButton>
          <KButton
            v-if="selectedRun"
            kind="secondary"
            :disabled="busy[`delete:${selectedRun.id}`]"
            @click="deleteSelectedRun"
          >
            {{ t('devVisualReview.deleteRun') }}
          </KButton>
        </div>

        <KCard v-if="createOpen">
          <form class="flex flex-col gap-4" @submit.prevent="submitCreateRun">
            <p class="text-body text-text-secondary">{{ t('devVisualReview.createRunHint') }}</p>
            <KField v-model="createLabel" :label="t('devVisualReview.runLabel')" />
            <KField v-model="createCommitSha" :label="t('devVisualReview.commitSha')" />
            <KSelect
              v-model="createSource"
              :label="t('devVisualReview.source')"
              :options="[
                { value: 'ci', label: 'ci' },
                { value: 'manual', label: 'manual' },
                { value: 'import', label: 'import' },
              ]"
            />
            <div
              v-for="(entry, index) in createScreenshots"
              :key="index"
              class="flex flex-col gap-3"
            >
              <KField v-model="entry.testId" :label="t('devVisualReview.screenshotTestId')" />
              <KField v-model="entry.objectKey" :label="t('devVisualReview.screenshotObjectKey')" />
            </div>
            <div class="flex gap-3">
              <KButton
                kind="secondary"
                @click="createScreenshots.push({ testId: '', objectKey: '' })"
              >
                {{ t('devVisualReview.addScreenshot') }}
              </KButton>
              <KButton type="submit" :disabled="busy.createRun">
                {{ t('devVisualReview.submitRun') }}
              </KButton>
              <KButton kind="ghost" @click="createOpen = false">
                {{ t('devVisualReview.cancel') }}
              </KButton>
            </div>
          </form>
        </KCard>

        <div
          v-if="runs.length === 0"
          class="rounded-lg border border-border-default bg-surface-primary p-5"
        >
          <p class="text-body text-text-primary">{{ t('devVisualReview.emptyRuns') }}</p>
        </div>

        <div v-if="runs.length > 0" class="flex flex-col gap-3">
          <h2 class="text-h2 font-semibold text-text-primary">{{ t('devVisualReview.runs') }}</h2>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="run in runs"
              :key="run.id"
              type="button"
              class="rounded-full border px-3 py-1.5 text-small font-medium"
              :class="
                selectedRunId === run.id
                  ? 'border-border-strong bg-surface-inverse text-text-inverse'
                  : 'border-border-default bg-surface-primary text-text-primary'
              "
              @click="selectRun(run.id)"
            >
              {{ run.label }} —
              {{ t('devVisualReview.screenshotCount', { count: run.screenshotCount }) }}
            </button>
          </div>
        </div>

        <div
          v-if="detail && changedCount > 0"
          class="rounded-lg border border-status-warning bg-status-warning-bg px-4 py-3 text-body text-status-warning"
        >
          {{ t('devVisualReview.visualChangeAlert', { count: changedCount }) }}
        </div>

        <div v-if="detail" class="flex flex-col gap-5">
          <div
            v-for="screenshot in detail.screenshots"
            :key="screenshot.id"
            class="flex flex-col gap-4 rounded-lg border border-border-default bg-surface-primary p-4"
          >
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="min-w-0 flex-1 text-body font-semibold text-text-primary">
                {{ screenshot.testId }}
              </h3>
              <KChip
                v-if="screenshot.latestDecision"
                :tone="decisionTone(screenshot.latestDecision.decision)"
              >
                {{ decisionLabel(screenshot.latestDecision.decision) }}
              </KChip>
              <KChip v-else tone="warning">{{ t('devVisualReview.unreviewed') }}</KChip>
              <KChip
                v-if="
                  screenshot.comparison &&
                  screenshot.comparison.diffRatio > VISUAL_REVIEW_CHANGE_THRESHOLD
                "
                tone="danger"
              >
                {{ t('devVisualReview.diffRatio') }}:
                {{ (screenshot.comparison.diffRatio * 100).toFixed(3) }}%
              </KChip>
            </div>

            <div class="flex flex-wrap gap-2">
              <KButton
                kind="secondary"
                size="sm"
                :disabled="viewModeFor(screenshot.id) === 'candidate'"
                @click="viewModes[screenshot.id] = 'candidate'"
              >
                {{ t('devVisualReview.viewCandidate') }}
              </KButton>
              <KButton
                kind="secondary"
                size="sm"
                :disabled="
                  viewModeFor(screenshot.id) === 'baseline' || !screenshot.baselineScreenshotId
                "
                @click="viewModes[screenshot.id] = 'baseline'"
              >
                {{ t('devVisualReview.viewBaseline') }}
              </KButton>
              <KButton
                kind="secondary"
                size="sm"
                :disabled="viewModeFor(screenshot.id) === 'diff' || !screenshot.comparison"
                @click="viewModes[screenshot.id] = 'diff'"
              >
                {{ t('devVisualReview.viewDiff') }}
              </KButton>
              <KButton
                kind="secondary"
                size="sm"
                :disabled="busy[`compare:${screenshot.id}`] || !screenshot.baselineScreenshotId"
                @click="computeComparison(screenshot.id)"
              >
                {{ t('devVisualReview.computeComparison') }}
              </KButton>
            </div>

            <div
              v-if="screenshot.baselineScreenshotId && screenshot.comparison"
              class="flex flex-wrap gap-4 text-small text-text-secondary"
            >
              <span
                >{{ t('devVisualReview.diffPixels') }}:
                {{ screenshot.comparison.differingPixels }}</span
              >
              <span
                >{{ t('devVisualReview.diffRatio') }}:
                {{ (screenshot.comparison.diffRatio * 100).toFixed(4) }}%</span
              >
            </div>
            <p
              v-if="screenshot.baselineScreenshotId && !screenshot.comparison"
              class="text-small text-text-secondary"
            >
              {{ t('devVisualReview.noComparison') }}
            </p>
            <p v-if="!screenshot.baselineScreenshotId" class="text-small text-text-secondary">
              {{ t('devVisualReview.noBaseline') }}
            </p>

            <div
              v-if="imageUrlFor(screenshot)"
              class="overflow-hidden rounded-lg border border-border-default"
            >
              <img
                :src="imageUrlFor(screenshot)!"
                :alt="screenshot.testId"
                class="max-h-[520px] w-full object-contain"
              />
            </div>
            <p
              v-else-if="
                viewModeFor(screenshot.id) === 'baseline' && !screenshot.baselineScreenshotId
              "
              class="text-small text-text-secondary"
            >
              {{ t('devVisualReview.noBaseline') }}
            </p>
            <p
              v-else-if="viewModeFor(screenshot.id) === 'diff' && !screenshot.comparison"
              class="text-small text-text-secondary"
            >
              {{ t('devVisualReview.noComparison') }}
            </p>

            <div v-if="screenshot.latestDecision" class="text-small text-text-secondary">
              <span>{{
                t('devVisualReview.decisionBy', {
                  decision: decisionLabel(screenshot.latestDecision.decision),
                  actor: screenshot.latestDecision.actorName ?? '—',
                })
              }}</span>
              <span>
                —
                {{
                  t('devVisualReview.decisionRecordedAt', {
                    date: formatDate(screenshot.latestDecision.createdAt),
                  })
                }}</span
              >
            </div>

            <div class="flex flex-col gap-3 border-t border-border-default pt-3">
              <KField
                v-model="decisionReasons[screenshot.id]"
                :label="t('devVisualReview.decisionReason')"
                :hint="t('devVisualReview.decisionReasonHint')"
              />
              <div class="flex flex-wrap gap-2">
                <KButton
                  kind="secondary"
                  size="sm"
                  :disabled="busy[screenshot.id]"
                  @click="submitDecision(screenshot.id, 'approved')"
                >
                  {{ t('devVisualReview.approve') }}
                </KButton>
                <KButton
                  kind="secondary"
                  size="sm"
                  :disabled="busy[screenshot.id]"
                  @click="submitDecision(screenshot.id, 'rejected')"
                >
                  {{ t('devVisualReview.reject') }}
                </KButton>
                <KButton
                  kind="secondary"
                  size="sm"
                  :disabled="busy[screenshot.id]"
                  @click="submitDecision(screenshot.id, 'needs_changes')"
                >
                  {{ t('devVisualReview.needsChangesAction') }}
                </KButton>
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="selectedRunId && !detail"
          class="rounded-lg border border-border-default bg-surface-primary p-5"
        >
          <p class="text-body text-text-primary">{{ t('devVisualReview.selectRun') }}</p>
        </div>
      </template>
    </div>
  </AppShell>
</template>
