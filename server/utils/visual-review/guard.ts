import { createError } from 'h3'
import { useRuntimeConfig } from '#imports'

export function isVisualReviewEnabled(): boolean {
  // Dev-only: never available in a production deployment, even if the
  // enable flag and bucket are both supplied.
  if (process.env.NODE_ENV === 'production') return false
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
