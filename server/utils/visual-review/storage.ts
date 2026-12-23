import { useRuntimeConfig } from '#imports'
import { createObjectStorage, type ObjectStorage } from '../object-storage'

export function useVisualReviewStorage(): ObjectStorage {
  const config = useRuntimeConfig()
  const bucket = (config.visualReview as { bucket?: unknown } | undefined)?.bucket
  if (typeof bucket !== 'string' || !bucket.trim()) {
    throw new Error('Visual review bucket is not configured')
  }
  return createObjectStorage({
    endpoint: config.objectStorage.endpoint,
    region: config.objectStorage.region,
    bucket,
    accessKeyId: config.objectStorage.accessKeyId,
    secretAccessKey: config.objectStorage.secretAccessKey,
  })
}
