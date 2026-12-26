import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StudentPage from '../../app/pages/student/index.vue'
import StudentResultPage from '../../app/pages/student/results/[id].vue'

const SUBMISSION_ID = '11111111-1111-4111-8111-111111111111'

const { api } = vi.hoisted(() => ({
  api: {
    listMode: 'list' as 'list' | 'empty' | 'error' | 'paginated' | 'page2-error',
    detailMode: 'detail' as 'detail' | 'appeal' | 'not-found' | 'resolved',
    appealCalls: [] as unknown[],
    listCalls: 0,
  },
}))

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))
mockNuxtImport('useRoute', () => () => ({
  path: `/student/results/${SUBMISSION_ID}`,
  params: { id: SUBMISSION_ID },
  query: {},
  matched: [] as unknown[],
}))

registerEndpoint(`/api/student/results/${SUBMISSION_ID}`, {
  method: 'GET',
  handler: () => {
    if (api.detailMode === 'not-found') {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    if (api.detailMode === 'resolved') {
      return {
        submissionId: SUBMISSION_ID,
        title: 'Pythagorova věta',
        totalPoints: 16,
        maxPoints: 20,
        publishedAt: '2026-03-13T09:41:00.000Z',
        publicationVersion: 1,
        overallFeedback: 'Správný postup, chybí odmocnění výsledku.',
        criteria: [
          {
            name: 'Úloha 1',
            points: 3,
            maxPoints: 5,
            feedback: 'Správně určená přepona.',
          },
        ],
        appeal: {
          status: 'accepted',
          teacherResponse: 'Souhlasím, hodnocení opravím.',
        },
      }
    }
    return {
      submissionId: SUBMISSION_ID,
      title: 'Pythagorova věta',
      totalPoints: 16,
      maxPoints: 20,
      publishedAt: '2026-03-13T09:41:00.000Z',
      publicationVersion: 1,
      overallFeedback: 'Správný postup, chybí odmocnění výsledku.',
      criteria: [
        {
          name: 'Úloha 1',
          points: 3,
          maxPoints: 5,
          feedback: 'Správně určená přepona.',
        },
      ],
      appeal: api.detailMode === 'appeal' ? { status: 'under_review' } : null,
    }
  },
})

registerEndpoint('/api/student/results', {
  method: 'GET',
  handler: () => {
    if (api.listMode === 'error' || (api.listMode === 'page2-error' && api.listCalls > 0)) {
      throw createError({ statusCode: 500, message: 'errors.unexpected' })
    }
    if (api.listMode === 'empty') {
      return { items: [], nextCursor: null }
    }
    if (api.listMode === 'paginated' || api.listMode === 'page2-error') {
      if (api.listCalls > 0) {
        return {
          items: [
            {
              submissionId: '22222222-2222-4222-8222-222222222222',
              title: 'Kvadratické rovnice',
              totalPoints: 4,
              maxPoints: 10,
              publishedAt: '2025-01-01T00:00:00.000Z',
              publicationVersion: 1,
            },
          ],
          nextCursor: null,
        }
      }
      api.listCalls += 1
      return {
        items: [
          {
            submissionId: SUBMISSION_ID,
            title: 'Pythagorova věta',
            totalPoints: 16,
            maxPoints: 20,
            publishedAt: '2026-03-13T09:41:00.000Z',
            publicationVersion: 1,
          },
        ],
        nextCursor: 'cursor-1',
      }
    }
    api.listCalls += 1
    return {
      items: [
        {
          submissionId: SUBMISSION_ID,
          title: 'Pythagorova věta',
          totalPoints: 16,
          maxPoints: 20,
          publishedAt: '2026-03-13T09:41:00.000Z',
          publicationVersion: 1,
        },
      ],
      nextCursor: null,
    }
  },
})

registerEndpoint(`/api/submissions/${SUBMISSION_ID}/appeals`, {
  method: 'POST',
  handler: async (event) => {
    const body = await import('h3').then((m) => m.readBody(event))
    api.appealCalls.push(body)
    setResponseStatus(event, 201)
    return { appeal: { status: 'open' } }
  },
})

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('cs')
  api.listMode = 'list'
  api.detailMode = 'detail'
  api.appealCalls = []
  api.listCalls = 0
})

describe('student results list', () => {
  it('renders published results with scores and detail links', async () => {
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.get('h1').text()).toBe('Moje výsledky')
    const link = wrapper.get(`a[href="/student/results/${SUBMISSION_ID}"]`)
    expect(link.text()).toContain('Pythagorova věta')
    expect(link.text()).toContain('16 / 20')
  })

  it('shows an empty state with a join link when there are no results', async () => {
    api.listMode = 'empty'
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.get('main').text()).toContain('Zatím žádné zveřejněné výsledky')
    expect(wrapper.get('a[href="/join"]').text()).toContain('Připojit se k třídě')
  })

  it('loads the next page on load-more', async () => {
    api.listMode = 'paginated'
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.text()).toContain('Pythagorova věta')
    const loadMore = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Načíst další výsledky'))
    expect(loadMore).toBeTruthy()
    await loadMore!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Kvadratické rovnice')
    })
  })

  it('keeps loaded results and shows an inline error when load-more fails', async () => {
    api.listMode = 'page2-error'
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.text()).toContain('Pythagorova věta')
    const loadMore = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Načíst další výsledky'))
    expect(loadMore).toBeTruthy()
    await loadMore!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Další výsledky se nepodařilo načíst')
    })
    expect(wrapper.text()).toContain('Pythagorova věta')
    expect(wrapper.findAll('button').find((b) => b.text().includes('Zkuste to znovu'))).toBeTruthy()
  })

  it('shows an error state and recovers on retry', async () => {
    api.listMode = 'error'
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.get('main').text()).toContain('Výsledky se nepodařilo načíst')

    api.listMode = 'list'
    const retry = wrapper.findAll('button').find((b) => b.text().includes('Zkuste to znovu'))
    expect(retry).toBeTruthy()
    await retry!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Pythagorova věta')
    })
  })
})

describe('student result detail', () => {
  it('renders score, feedback and criteria and submits an appeal', async () => {
    const wrapper = await mountSuspended(StudentResultPage)

    expect(wrapper.get('h1').text()).toBe('Pythagorova věta')
    expect(wrapper.text()).toContain('16 / 20')
    expect(wrapper.text()).toContain('Správný postup, chybí odmocnění výsledku.')
    expect(wrapper.text()).toContain('Úloha 1')

    await wrapper.get('#appeal-reason').setValue('Postup byl správný, chybí jen odmocnění.')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Námitka byla odeslána. Učitel ji posoudí.')
    })
    expect(api.appealCalls).toHaveLength(1)
  })

  it('shows the appeal status instead of the form when an appeal is already filed', async () => {
    api.detailMode = 'appeal'
    const wrapper = await mountSuspended(StudentResultPage)

    expect(wrapper.text()).toContain('Námitka se posuzuje')
    expect(wrapper.find('#appeal-reason').exists()).toBe(false)
  })

  it('shows the teacher response for a resolved appeal', async () => {
    api.detailMode = 'resolved'
    const wrapper = await mountSuspended(StudentResultPage)

    expect(wrapper.text()).toContain('Souhlasím, hodnocení opravím.')
    expect(wrapper.find('#appeal-reason').exists()).toBe(false)
  })

  it('shows a not-found state for unavailable results', async () => {
    api.detailMode = 'not-found'
    const wrapper = await mountSuspended(StudentResultPage)

    expect(wrapper.get('main').text()).toContain('Výsledek nebyl nalezen')
    expect(wrapper.get('a[href="/student"]').exists()).toBe(true)
  })
})
