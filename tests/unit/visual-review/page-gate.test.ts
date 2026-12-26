import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import visualReview from '../../../app/middleware/visual-review'

const { fetchMock, navigateToMock, requestHeadersMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  navigateToMock: vi.fn((target: unknown) => target),
  requestHeadersMock: vi.fn(() => ({ cookie: 'session=test-session' })),
}))

mockNuxtImport('navigateTo', () => navigateToMock)
mockNuxtImport('$fetch', () => fetchMock)
mockNuxtImport('useRequestHeaders', () => requestHeadersMock)

describe('visual review page gate', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    navigateToMock.mockClear()
  })

  it('redirects to the dashboard when visual review is disabled', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('Not found'), { statusCode: 404 }))

    await visualReview()

    expect(navigateToMock).toHaveBeenCalledWith('/dashboard')
  })

  it('redirects to the dashboard when the request is forbidden', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('Forbidden'), { statusCode: 403 }))

    await visualReview()

    expect(navigateToMock).toHaveBeenCalledWith('/dashboard')
  })

  it('allows teachers through when visual review is enabled', async () => {
    fetchMock.mockResolvedValue({ runs: [] })

    await expect(visualReview()).resolves.toBeUndefined()
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('forwards the session cookie when probing', async () => {
    fetchMock.mockResolvedValue({ runs: [] })

    await visualReview()

    expect(fetchMock).toHaveBeenCalledWith('/api/dev/visual-review/runs', {
      headers: { cookie: 'session=test-session' },
    })
    expect(navigateToMock).not.toHaveBeenCalled()
  })
})
