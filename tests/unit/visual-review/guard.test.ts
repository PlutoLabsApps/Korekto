import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { describe, expect, it, beforeEach } from 'vitest'
import {
  assertVisualReviewEnabled,
  isVisualReviewEnabled,
} from '../../../server/utils/visual-review/guard'

const { runtimeConfig } = vi.hoisted(() => ({
  runtimeConfig: { visualReview: { enabled: false, bucket: '' } },
}))

mockNuxtImport('useRuntimeConfig', (original) => () => ({
  ...original(),
  visualReview: runtimeConfig.visualReview,
}))

describe('visual review guard', () => {
  beforeEach(() => {
    runtimeConfig.visualReview.enabled = false
    runtimeConfig.visualReview.bucket = ''
  })

  it('is disabled by default', () => {
    expect(isVisualReviewEnabled()).toBe(false)
    expect(() => assertVisualReviewEnabled()).toThrowError(
      expect.objectContaining({ statusCode: 404 }),
    )
  })

  it('stays disabled when enabled but no bucket is configured', () => {
    runtimeConfig.visualReview.enabled = true
    expect(isVisualReviewEnabled()).toBe(false)
  })

  it('is enabled only with both the flag and a bucket', () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    expect(isVisualReviewEnabled()).toBe(true)
    expect(() => assertVisualReviewEnabled()).not.toThrow()
  })

  it('stays disabled in production even with the flag and a bucket', () => {
    runtimeConfig.visualReview.enabled = true
    runtimeConfig.visualReview.bucket = 'ui-tests'
    const previousNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      expect(isVisualReviewEnabled()).toBe(false)
      expect(() => assertVisualReviewEnabled()).toThrowError(
        expect.objectContaining({ statusCode: 404 }),
      )
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = previousNodeEnv
    }
  })
})
