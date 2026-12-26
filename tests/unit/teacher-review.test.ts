import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TeacherAssignmentPage from '../../app/pages/teacher/assignments/[id].vue'
import TeacherReviewPage from '../../app/pages/teacher/assignments/[id]/review/[submissionId].vue'

const route = vi.hoisted(() => ({
  path: '/teacher/assignments/pythagorova-veta',
  params: { id: 'pythagorova-veta', submissionId: 'eliska-prochazkova' },
  matched: [] as unknown[],
}))

const navigateTo = vi.hoisted(() => vi.fn())

mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

const ASSIGNMENT_DTO = {
  id: 'pythagorova-veta',
  classId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  className: '8. A',
  title: 'Pythagorova věta – opakování',
  description: 'Vypočítejte strany.',
  gradingNotes: 'Boduj postup.',
  dueAt: '2027-03-14T12:00:00Z',
  maxPoints: 20,
  criteria: [
    {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      name: 'Úloha 1',
      description: 'Jednoduchá rovnice',
      maxPoints: 10,
      position: 1,
    },
    {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      name: 'Úloha 2',
      description: '',
      maxPoints: 10,
      position: 2,
    },
  ],
  submittedCount: 24,
  createdAt: '2026-03-01T00:00:00Z',
  updatedAt: '2026-03-01T00:00:00Z',
}

const api = vi.hoisted(() => ({
  assignment: null as null | (typeof ASSIGNMENT_DTO & { title?: string }),
  patches: [] as Record<string, unknown>[],
  criteriaReplaces: [] as Record<string, unknown>[],
  deleted: false,
}))

registerEndpoint('/api/assignments/pythagorova-veta', {
  handler: async (event) => {
    if (event.method === 'DELETE') {
      api.deleted = true
      return { deleted: true }
    }
    if (event.method === 'PATCH') {
      const body = (await readBody(event)) as Record<string, unknown>
      api.patches.push(body)
      return { assignment: { ...ASSIGNMENT_DTO, ...body } }
    }
    return { assignment: api.assignment ?? ASSIGNMENT_DTO }
  },
})
registerEndpoint('/api/assignments/pythagorova-veta/criteria', {
  method: 'PUT',
  handler: async (event) => {
    api.criteriaReplaces.push((await readBody(event)) as Record<string, unknown>)
    return { assignment: { ...ASSIGNMENT_DTO, criteria: [] } }
  },
})

const assignmentPath = '/teacher/assignments/pythagorova-veta'
const reviewPath = `${assignmentPath}/review/detail-submission-4`

const DETAIL_ASSIGNMENT_ID = 'pythagorova-veta'
const DETAIL_STATUSES = [
  'uploaded',
  'queued',
  'processing',
  'failed',
  'needs_review',
  'approved',
  'rejected',
  'published',
] as const
const DETAIL_STATUS_LABELS = [
  'Nahráno',
  'Ve frontě',
  'Zpracovává se',
  'Selhalo',
  'Ke kontrole',
  'Schváleno',
  'Zamítnuto',
  'Zveřejněno',
]
const DETAIL_STUDENT_NAMES = [
  'Eliška Procházková',
  'Tomáš Dvořák',
  'Anna Malá',
  'Petr Svoboda',
  'Lucie Králová',
  'Jan Horák',
  'Marie Černá',
  'Filip Novotný',
]

registerEndpoint(`/api/assignments/${DETAIL_ASSIGNMENT_ID}/submissions`, () => ({
  items: DETAIL_STATUSES.map((status, index) => ({
    id: `detail-submission-${index}`,
    assignmentId: DETAIL_ASSIGNMENT_ID,
    studentId: index === 0 ? null : `detail-student-${index}`,
    studentName: index === 0 ? null : DETAIL_STUDENT_NAMES[index],
    status,
    createdAt: '2025-03-12T14:02:00.000Z',
    updatedAt: '2025-03-12T14:02:00.000Z',
    files: [
      {
        id: `detail-file-${index}`,
        originalFilename: `prace-${index}.png`,
        mimeType: 'image/png',
        sizeBytes: 24,
        pageOrder: 1,
        confirmedAt: '2025-03-12T14:03:00.000Z',
      },
    ],
  })),
  nextCursor: null,
}))

async function mountDetail() {
  const wrapper = await mountSuspended(TeacherAssignmentPage)
  for (let index = 0; index < 4; index += 1) await flushPromises()
  return wrapper
}

describe('teacher assignment detail', () => {
  beforeEach(() => {
    route.path = assignmentPath
    api.assignment = null
    api.patches = []
    api.criteriaReplaces = []
    api.deleted = false
  })

  it('renders assignment metadata and all eight submission states from the API', async () => {
    const wrapper = await mountDetail()

    expect(wrapper.get('[data-assignment-title]').text()).toBe('Pythagorova věta – opakování')
    expect(wrapper.get('[data-assignment-meta]').text()).toContain(
      '8. A, max. 20 bodů, termín do 14. 3. 2027',
    )
    expect(wrapper.get('[data-assignment-status]').exists()).toBe(true)
    expect(wrapper.get('[data-assignment-criteria]').exists()).toBe(true)

    const rows = wrapper.findAll('[data-submission-row]')
    expect(rows).toHaveLength(8)
    expect(rows.map((row) => row.get('[data-status-chip]').text())).toEqual(DETAIL_STATUS_LABELS)
    expect(rows.map((row) => row.get('[data-student-name]').text())).toEqual([
      'Bez přiřazení',
      ...DETAIL_STUDENT_NAMES.slice(1),
    ])
    expect(wrapper.findAll('[data-submission-file]')).toHaveLength(8)

    const stats = wrapper.findAll('[data-assignment-stats] article').map((stat) => stat.text())
    expect(stats).toHaveLength(4)
    expect(stats[0]).toContain('Odevzdáno celkem')
    expect(stats[0]).toContain('8')
    expect(stats[1]).toContain('Probíhá')
    expect(stats[1]).toContain('3')
    expect(stats[2]).toContain('Ke kontrole')
    expect(stats[2]).toContain('4')
    expect(stats[3]).toContain('Zveřejněno')
    expect(stats[3]).toContain('1')
  })

  it('keeps the review link, back link and the upload/assign controls usable', async () => {
    const wrapper = await mountDetail()
    const main = wrapper.get('main')

    expect(main.findAll(`a[href="${reviewPath}"]`)).toHaveLength(1)
    expect(wrapper.get('a[aria-label="Zpět"]').attributes('href')).toBe('/teacher')

    const upload = wrapper.findAll('button').find((button) => button.text() === 'Nahrát práci')
    expect(upload).toBeDefined()
    expect(upload!.attributes('disabled')).toBeUndefined()
    expect(upload!.classes()).not.toContain('opacity-50')

    const assign = wrapper.findAll('button').filter((button) => button.text() === 'Přiřadit')
    expect(assign).toHaveLength(1)
    expect(assign[0]!.attributes('disabled')).toBeUndefined()
    expect(assign[0]!.classes()).not.toContain('opacity-50')

    navigateTo.mockClear()
    await upload!.trigger('click')
    for (let index = 0; index < 4; index += 1) await flushPromises()
    expect(wrapper.get('[data-upload-form]').exists()).toBe(true)
    expect(navigateTo).not.toHaveBeenCalled()
    const edit = wrapper.get('[data-edit-assignment]')
    expect(edit.text()).toBe('Upravit')
    expect(edit.attributes('disabled')).toBeUndefined()
    expect(wrapper.get('[data-delete-assignment]').attributes('aria-label')).toBe('Smazat zadání')
  })

  it('opens the edit dialog prefilled from the API and saves a title-only edit via PATCH', async () => {
    const wrapper = await mountSuspended(TeacherAssignmentPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('[data-assignment-loading]').exists()).toBe(false))
    await flushPromises()

    await wrapper.get('[data-edit-assignment]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    expect(dialog.get('h2').text()).toBe('Upravit zadání')
    expect(wrapper.get<HTMLInputElement>('#assignment-name').element.value).toBe(
      'Pythagorova věta – opakování',
    )
    expect(wrapper.get<HTMLInputElement>('#assignment-points').element.value).toBe('20')
    expect(wrapper.get('#assignment-class').attributes('disabled')).toBeDefined()
    const names = wrapper
      .get('[data-criteria-editor]')
      .findAll<HTMLInputElement>('ol input[type="text"]')
    expect(names.map((input) => input.element.value)).toEqual(['Úloha 1', 'Úloha 2'])

    await wrapper.get('#assignment-name').setValue('Pythagorova věta – finální')
    await wrapper.get('#create-assignment-form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1))

    expect(api.patches[0]).toEqual({
      title: 'Pythagorova věta – finální',
      description: 'Vypočítejte strany.',
      gradingNotes: 'Boduj postup.',
      dueAt: '2027-03-14T12:00:00.000Z',
    })
    expect(api.criteriaReplaces).toEqual([])
    await vi.waitFor(() => expect(wrapper.findAll('dialog[open]')).toHaveLength(0))
  })

  it('deletes the assignment after confirmation and returns to the dashboard', async () => {
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true),
    )
    const wrapper = await mountSuspended(TeacherAssignmentPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('[data-assignment-loading]').exists()).toBe(false))
    await flushPromises()

    await wrapper.get('[data-delete-assignment]').trigger('click')
    await vi.waitFor(() => expect(api.deleted).toBe(true))
    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/teacher'))
    vi.unstubAllGlobals()
  })

  it('delegates a nested review URL instead of rendering the assignment parent', async () => {
    route.path = reviewPath
    const wrapper = await mountSuspended(TeacherAssignmentPage, {
      global: { stubs: { NuxtPage: { template: '<div data-nested-review />' } } },
    })

    expect(wrapper.find('[data-nested-review]').exists()).toBe(true)
    expect(wrapper.find('[data-submissions-panel]').exists()).toBe(false)
  })

  it('contains the submissions table in a horizontal scroll region', async () => {
    const wrapper = await mountDetail()
    const region = wrapper.get('[data-submissions-list]')

    expect(region.classes()).toContain('overflow-x-auto')
  })
})

const REVIEW_ASSIGNMENT_ID = 'review-assignment'
const REVIEW_SUBMISSION_ID = 'review-submission'
const reviewAssignmentPath = `/teacher/assignments/${REVIEW_ASSIGNMENT_ID}`
const reviewSubmissionPath = `${reviewAssignmentPath}/review/${REVIEW_SUBMISSION_ID}`

const reviewApi = vi.hoisted(() => ({
  gradeCalls: 0,
  approveBodies: [] as unknown[],
  rejectBodies: [] as unknown[],
  applyBodies: [] as unknown[],
  evaluationPutBodies: [] as unknown[],
  publishBodies: [] as unknown[],
  publishApprovedBodies: [] as unknown[],
  reopenBodies: [] as unknown[],
  approveFails: false,
  status: 'needs_review' as string,
  runVersion: 2,
  evaluation: null as null | Record<string, unknown>,
  history: [] as Record<string, unknown>[],
  publicationVersion: 0,
}))

function reviewHistoryEntry(action: string, changes: Record<string, unknown> = {}) {
  return {
    id: `history-${reviewApi.history.length + 1}-${action}`,
    submissionId: REVIEW_SUBMISSION_ID,
    actorId: 'teacher-1',
    action,
    fromStatus: 'needs_review',
    toStatus: 'needs_review',
    changes,
    createdAt: '2026-12-18T10:30:00.000Z',
  }
}

function evaluationFromRun(version: number) {
  const run = reviewRun(version)
  return {
    submissionId: REVIEW_SUBMISSION_ID,
    sourceAiRunId: run.id,
    recognizedText: run.recognizedText,
    overallFeedback: run.overallFeedback,
    totalPoints: run.criteria.reduce((sum, item) => sum + item.score, 0),
    reviewedById: 'teacher-1',
    reviewedAt: '2026-12-18T10:30:00.000Z',
    criteria: run.criteria.map((item) => ({
      criterionId: item.criterionId,
      points: item.score,
      feedback: item.feedback,
      uncertainResolved: !item.uncertain,
    })),
  }
}

const reviewRun = (version: number) => {
  if (version === 1) {
    return {
      id: `review-run-${version}`,
      submissionId: REVIEW_SUBMISSION_ID,
      version,
      provider: 'mock',
      model: 'mock-deterministic',
      status: 'succeeded' as const,
      recognizedText: 'Older run recognized text.',
      overallFeedback: 'Older run feedback: 3 of 20 points suggested.',
      promptTokens: 0,
      completionTokens: 0,
      estimatedCostCents: 0,
      latencyMs: 3,
      errorCode: null,
      createdAt: '2026-12-18T09:30:00.000Z',
      criteria: [
        {
          criterionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          name: 'Úloha 1',
          maxPoints: 10,
          score: 1,
          feedback: 'Older mock suggestion for "Úloha 1".',
          uncertain: false,
          uncertaintyReason: null,
        },
        {
          criterionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          name: 'Úloha 2',
          maxPoints: 10,
          score: 2,
          feedback: 'Older mock suggestion for "Úloha 2".',
          uncertain: true,
          uncertaintyReason: 'ai.lowConfidence',
        },
      ],
    }
  }
  return {
    id: `review-run-${version}`,
    submissionId: REVIEW_SUBMISSION_ID,
    version,
    provider: 'mock',
    model: 'mock-deterministic',
    status: 'succeeded' as const,
    recognizedText: 'Synthetic text extraction (prototype; real OCR arrives with #22).',
    overallFeedback: 'Deterministic mock grading: 9 of 20 points suggested across 2 criteria.',
    promptTokens: 0,
    completionTokens: 0,
    estimatedCostCents: 0,
    latencyMs: 3,
    errorCode: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    criteria: [
      {
        criterionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        name: 'Úloha 1',
        maxPoints: 10,
        score: 8.5,
        feedback: 'Mock suggestion for "Úloha 1": 8.5 of 10 points.',
        uncertain: false,
        uncertaintyReason: null,
      },
      {
        criterionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        name: 'Úloha 2',
        maxPoints: 10,
        score: 0.5,
        feedback: 'Mock suggestion for "Úloha 2": 0.5 of 10 points.',
        uncertain: true,
        uncertaintyReason: 'ai.lowConfidence',
      },
    ],
  }
}

registerEndpoint(`/api/assignments/${REVIEW_ASSIGNMENT_ID}`, () => ({
  assignment: {
    id: REVIEW_ASSIGNMENT_ID,
    classId: 'class-8a',
    className: '8. A',
    title: 'Pythagorova věta',
    description: '',
    gradingNotes: '',
    dueAt: null,
    maxPoints: 20,
    criteria: [
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        name: 'Úloha 1',
        description: '',
        maxPoints: 10,
        position: 1,
      },
      {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        name: 'Úloha 2',
        description: '',
        maxPoints: 10,
        position: 2,
      },
    ],
    submittedCount: 1,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
  },
}))

registerEndpoint(`/api/assignments/${REVIEW_ASSIGNMENT_ID}/submissions`, () => ({
  items: [
    {
      id: REVIEW_SUBMISSION_ID,
      assignmentId: REVIEW_ASSIGNMENT_ID,
      studentId: 'student-1',
      studentName: 'Eliška Procházková',
      status: reviewApi.status,
      publicationVersion: reviewApi.publicationVersion,
      createdAt: '2026-12-18T09:00:00.000Z',
      updatedAt: '2026-12-18T09:00:00.000Z',
      files: [
        {
          id: 'file-1',
          originalFilename: 'prace.png',
          mimeType: 'image/png',
          sizeBytes: 32,
          pageOrder: 1,
          confirmedAt: '2026-12-18T09:01:00.000Z',
        },
      ],
    },
  ],
  nextCursor: null,
}))

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/evaluation`, {
  method: 'GET',
  handler: async () => ({ evaluation: reviewApi.evaluation }),
})
registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/history`, {
  method: 'GET',
  handler: async () => ({ items: reviewApi.history, nextCursor: null }),
})
registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/ai-runs`, () => ({
  items: [reviewRun(reviewApi.runVersion), reviewRun(1)],
}))

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/apply-ai-run`, async (event) => {
  const body = (await readBody(event)) as { aiRunId?: string }
  reviewApi.applyBodies.push(body)
  const version = Number(body.aiRunId?.replace('review-run-', '') ?? NaN)
  if (!Number.isInteger(version) || version < 1) {
    return new Response(JSON.stringify({ statusCode: 404, message: 'errors.notFound' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    })
  }
  reviewApi.evaluation = evaluationFromRun(version)
  reviewApi.history.push(reviewHistoryEntry('ai_draft_applied', { aiRunId: body.aiRunId }))
  return { evaluation: reviewApi.evaluation }
})

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/evaluation`, {
  method: 'PUT',
  handler: async (event) => {
    const body = (await readBody(event)) as {
      recognizedText?: string
      overallFeedback?: string
      criteria?: {
        criterionId: string
        points: number
        feedback: string
        uncertainResolved?: boolean
      }[]
    }
    reviewApi.evaluationPutBodies.push(body)
    reviewApi.evaluation = {
      submissionId: REVIEW_SUBMISSION_ID,
      sourceAiRunId:
        typeof reviewApi.evaluation?.sourceAiRunId === 'string'
          ? reviewApi.evaluation.sourceAiRunId
          : null,
      recognizedText: body.recognizedText ?? '',
      overallFeedback: body.overallFeedback ?? '',
      totalPoints: (body.criteria ?? []).reduce((sum, item) => sum + item.points, 0),
      reviewedById: 'teacher-1',
      reviewedAt: '2026-12-18T10:30:00.000Z',
      criteria: (body.criteria ?? []).map((item) => ({
        criterionId: item.criterionId,
        points: item.points,
        feedback: item.feedback,
        uncertainResolved: item.uncertainResolved ?? true,
      })),
    }
    reviewApi.history.push(
      reviewHistoryEntry('teacher_edited', { totalPoints: reviewApi.evaluation.totalPoints }),
    )
    return { evaluation: reviewApi.evaluation }
  },
})

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/publish`, async (event) => {
  reviewApi.publishBodies.push(await readBody(event))
  reviewApi.status = 'published'
  reviewApi.publicationVersion = 1
  reviewApi.history.push(reviewHistoryEntry('published', { publicationVersion: 1 }))
  return {
    submission: {
      id: REVIEW_SUBMISSION_ID,
      status: 'published',
      publicationVersion: 1,
      publishedAt: '2026-12-18T10:40:00.000Z',
    },
  }
})

registerEndpoint(`/api/assignments/${REVIEW_ASSIGNMENT_ID}/publish-approved`, async (event) => {
  reviewApi.publishApprovedBodies.push(await readBody(event))
  reviewApi.status = 'published'
  reviewApi.publicationVersion = 1
  reviewApi.history.push(reviewHistoryEntry('published', { publicationVersion: 1 }))
  return {
    published: [
      {
        submissionId: REVIEW_SUBMISSION_ID,
        publicationVersion: 1,
        publishedAt: '2026-12-18T10:40:00.000Z',
      },
    ],
  }
})

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/reopen`, async (event) => {
  reviewApi.reopenBodies.push(await readBody(event))
  reviewApi.status = 'needs_review'
  reviewApi.history.push(reviewHistoryEntry('reopened'))
  return { submission: { id: REVIEW_SUBMISSION_ID, status: 'needs_review' } }
})

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/grade`, async () => {
  reviewApi.gradeCalls += 1
  reviewApi.runVersion += 1
  reviewApi.status = 'needs_review'
  return { run: reviewRun(reviewApi.runVersion) }
})

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/approve`, async (event) => {
  reviewApi.approveBodies.push(await readBody(event))
  if (reviewApi.approveFails) {
    return new Response(
      JSON.stringify({ statusCode: 409, message: 'errors.invalidStateTransition' }),
      {
        status: 409,
        headers: { 'content-type': 'application/json' },
      },
    )
  }
  reviewApi.status = 'approved'
  return {
    submission: {
      id: REVIEW_SUBMISSION_ID,
      status: 'approved',
      approvedAt: '2026-12-18T10:05:00.000Z',
    },
  }
})

registerEndpoint(`/api/submissions/${REVIEW_SUBMISSION_ID}/reject`, async (event) => {
  reviewApi.rejectBodies.push(await readBody(event))
  reviewApi.status = 'rejected'
  return {
    submission: {
      id: REVIEW_SUBMISSION_ID,
      status: 'rejected',
      rejectionCode: 'wrong_assignment',
      rejectionReason: 'Špatná úloha.',
    },
  }
})

async function flushReview(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
  for (let index = 0; index < 6; index += 1) await flushPromises(wrapper)
}

async function mountReview() {
  const wrapper = await mountSuspended(TeacherReviewPage, { attachTo: document.body })
  await flushReview(wrapper)
  return wrapper
}

describe('teacher AI review', () => {
  beforeEach(() => {
    route.path = reviewSubmissionPath
    route.params = { id: REVIEW_ASSIGNMENT_ID, submissionId: REVIEW_SUBMISSION_ID }
    reviewApi.gradeCalls = 0
    reviewApi.approveBodies = []
    reviewApi.rejectBodies = []
    reviewApi.approveFails = false
    reviewApi.status = 'needs_review'
    reviewApi.runVersion = 2
    reviewApi.evaluation = null
    reviewApi.history = []
    reviewApi.applyBodies = []
    reviewApi.evaluationPutBodies = []
    reviewApi.publishBodies = []
    reviewApi.publishApprovedBodies = []
    reviewApi.reopenBodies = []
    reviewApi.publicationVersion = 0
  })

  it('renders the latest AI run with criteria, confidence chips and the status chip', async () => {
    const wrapper = await mountReview()
    const panel = wrapper.get('[data-review-panel]')

    expect(panel.get('[data-run-badge]').text()).toContain('mock · mock-deterministic')
    expect(panel.get('[data-run-version]').text()).toBe('Pokus 2')
    expect(panel.get('[data-status-chip]').text()).toBe('Ke kontrole')
    expect(panel.get('[data-recognized-text]').text()).toContain('Synthetic text extraction')
    const criteria = panel.findAll('[data-criterion]')
    expect(criteria).toHaveLength(2)
    expect(criteria[0]!.get('[data-criterion-score]').text()).toBe('8.5 / 10')
    expect(criteria[0]!.get('[data-confidence-chip]').text()).toBe('Spolehlivé')
    expect(criteria[1]!.get('[data-confidence-chip]').text()).toBe('Nejisto')
    expect(criteria[1]!.text()).toContain('Model označil tento návrh za nejistý.')
    expect(panel.get('[data-overall-feedback]').text()).toContain('Deterministic mock grading')
    expect(wrapper.get('[data-app-topbar]').text()).toContain('1 z 1')
    expect(wrapper.get('[data-app-topbar] a[aria-label="Zpět na zadání"]').attributes('href')).toBe(
      reviewAssignmentPath,
    )
    expect(wrapper.get('[data-file-name]').text()).toBe('prace.png')
  })

  it('runs AI grading from the review screen and shows the new version', async () => {
    const wrapper = await mountReview()
    await wrapper.get('[data-grade-button]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.gradeCalls).toBe(1)
    expect(wrapper.get('[data-run-version]').text()).toBe('Pokus 3')
    expect(wrapper.get('[data-action-success]').text()).toBe('AI hodnocení bylo dokončeno.')
  })

  it('approves after confirmation and flips the status chip', async () => {
    const wrapper = await mountReview()
    await wrapper.get('[data-approve-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.approveBodies).toEqual([{}])
    expect(wrapper.get('[data-status-chip]').text()).toBe('Schváleno')
    expect(wrapper.get('[data-action-success]').text()).toBe('Výsledek byl schválen.')
  })

  it('shows an alert when approval fails', async () => {
    reviewApi.approveFails = true
    const wrapper = await mountReview()
    await wrapper.get('[data-approve-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-confirm]').trigger('click')
    await flushReview(wrapper)

    const alert = wrapper.get('[data-action-error]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toBe('Neplatná změna stavu.')
    expect(wrapper.get('[data-status-chip]').text()).toBe('Ke kontrole')
  })

  it('rejects with a code and a reason', async () => {
    const wrapper = await mountReview()
    await wrapper.get('[data-reject-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('#reject-code').trigger('click')
    await wrapper.get('[data-select-option="wrong_assignment"]').trigger('click')
    await wrapper.get('#reject-reason').setValue('Špatná úloha.')
    await wrapper.get('[data-reject-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.rejectBodies).toEqual([{ code: 'wrong_assignment', reason: 'Špatná úloha.' }])
    expect(wrapper.get('[data-status-chip]').text()).toBe('Zamítnuto')
  })

  it('keeps the skip link and a focusable main', async () => {
    const wrapper = await mountReview()

    const skipLink = wrapper.get('a[href="#main-content"]')
    expect(skipLink.text()).toBe('Přeskočit na hlavní obsah')
    expect(wrapper.get('main#main-content').attributes('tabindex')).toBe('-1')
  })

  it('selects a prior AI run without populating the working evaluation', async () => {
    const wrapper = await mountReview()
    await wrapper.get('#ai-run-version').trigger('click')
    await wrapper.get('[data-select-option="review-run-1"]').trigger('click')
    await flushReview(wrapper)

    expect(wrapper.get('[data-run-version]').text()).toBe('Pokus 1')
    expect(wrapper.get('[data-recognized-text]').text()).toContain('Older run recognized text')
    expect(wrapper.get('[data-criterion-score]').text()).toBe('1 / 10')
    expect(wrapper.get('[data-evaluation-editor]').exists()).toBe(true)
    expect(
      wrapper.get('#evaluation-points-cccccccc-cccc-4ccc-8ccc-cccccccccccc')
        .element as HTMLInputElement,
    ).toHaveProperty('value', '')
    expect(wrapper.get('[data-apply-ai-run]').exists()).toBe(true)
  })

  it('applies a selected run and then edits and saves the working evaluation', async () => {
    const wrapper = await mountReview()
    await wrapper.get('#ai-run-version').trigger('click')
    await wrapper.get('[data-select-option="review-run-1"]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-apply-ai-run]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.applyBodies).toEqual([{ aiRunId: 'review-run-1' }])
    expect(
      (
        wrapper.get('#evaluation-points-cccccccc-cccc-4ccc-8ccc-cccccccccccc')
          .element as HTMLInputElement
      ).value,
    ).toBe('1')
    expect(wrapper.get('[data-save-evaluation]').attributes('disabled')).toBeDefined()

    await wrapper.get('#evaluation-points-cccccccc-cccc-4ccc-8ccc-cccccccccccc').setValue('9')
    await wrapper
      .get('#evaluation-feedback-cccccccc-cccc-4ccc-8ccc-cccccccccccc')
      .setValue('Opraveno.')
    await wrapper.get('#evaluation-recognized-text').setValue('opravený rozpoznaný text')
    await wrapper.get('[data-evaluation-form]').trigger('submit')
    await flushReview(wrapper)

    expect(reviewApi.evaluationPutBodies).toHaveLength(1)
    expect(reviewApi.evaluationPutBodies[0]).toMatchObject({
      recognizedText: 'opravený rozpoznaný text',
    })
    expect(
      (
        reviewApi.evaluationPutBodies[0] as {
          criteria: { criterionId: string; points: number; feedback: string }[]
        }
      ).criteria.find((item) => item.criterionId === 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
    ).toMatchObject({ points: 9, feedback: 'Opraveno.' })
    expect(wrapper.get('[data-action-success]').text()).toBe('Hodnocení bylo uloženo.')
    const historyEntries = wrapper.findAll('[data-history-entry]')
    expect(historyEntries.length).toBeGreaterThanOrEqual(2)
    expect(historyEntries[0]!.text()).toContain('Návrh AI byl použit jako hodnocení')
    expect(historyEntries[1]!.text()).toContain('Učitel upravil hodnocení')
  })

  it('blocks saving evaluation points above a criterion maximum', async () => {
    const wrapper = await mountReview()
    await wrapper.get('[data-apply-ai-run]').trigger('click')
    await flushReview(wrapper)

    await wrapper.get('#evaluation-points-cccccccc-cccc-4ccc-8ccc-cccccccccccc').setValue('11')
    await flushReview(wrapper)

    expect(wrapper.get('[data-save-evaluation]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-evaluation-form]').exists()).toBe(true)
    expect(reviewApi.evaluationPutBodies).toEqual([])
  })

  it('publishes only after approval and renders published history', async () => {
    const wrapper = await mountReview()
    expect(wrapper.find('[data-publish-button]').exists()).toBe(false)
    await wrapper.get('[data-apply-ai-run]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(wrapper.get('[data-status-chip]').text()).toBe('Schváleno')
    await wrapper.get('[data-publish-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-publish-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.publishBodies).toHaveLength(1)
    expect(wrapper.get('[data-status-chip]').text()).toBe('Zveřejněno')
    const historyEntries = wrapper.findAll('[data-history-entry]')
    expect(historyEntries.some((entry) => entry.text().includes('Výsledek byl zveřejněn'))).toBe(
      true,
    )
    expect(wrapper.get('[data-run-published]').exists()).toBe(true)
  })

  it('publishes approved evaluations in bulk only after approval', async () => {
    const wrapper = await mountReview()
    expect(wrapper.find('[data-publish-approved-button]').exists()).toBe(false)
    await wrapper.get('[data-apply-ai-run]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-confirm]').trigger('click')
    await flushReview(wrapper)

    await wrapper.get('[data-publish-approved-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-publish-approved-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.publishApprovedBodies).toHaveLength(1)
    expect(wrapper.get('[data-status-chip]').text()).toBe('Zveřejněno')
  })

  it('reopens a published submission for re-review', async () => {
    const wrapper = await mountReview()
    await wrapper.get('[data-apply-ai-run]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-approve-confirm]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-publish-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-publish-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(wrapper.get('[data-status-chip]').text()).toBe('Zveřejněno')
    await wrapper.get('[data-reopen-button]').trigger('click')
    await flushReview(wrapper)
    await wrapper.get('[data-reopen-confirm]').trigger('click')
    await flushReview(wrapper)

    expect(reviewApi.reopenBodies).toHaveLength(1)
    expect(wrapper.get('[data-status-chip]').text()).toBe('Ke kontrole')
  })
})
