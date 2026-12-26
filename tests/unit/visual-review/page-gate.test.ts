import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import visualReview from '../../../app/middleware/visual-review'

const { fetchMock, navigateToMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  navigateToMock: vi.fn((target: unknown) => target),
}))

mockNuxtImport('navigateTo', () => navigateToMock)
mockNuxtImport('$fetch', () => fetchMock)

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
})
