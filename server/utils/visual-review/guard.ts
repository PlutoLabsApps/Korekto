import { createError } from 'h3'
import { useRuntimeConfig } from '#imports'

export function isVisualReviewEnabled(): boolean {
  const config = useRuntimeConfig().visualReview as
    { enabled?: unknown; bucket?: unknown } | undefined
  return (
    config?.enabled === true && typeof config.bucket === 'string' && config.bucket.trim() !== ''
  )
}

export function assertVisualReviewEnabled(): void {
  if (!isVisualReviewEnabled()) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
}
