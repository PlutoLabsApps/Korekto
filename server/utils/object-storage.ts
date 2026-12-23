import { useRuntimeConfig } from '#imports'
import { createObjectStorage } from './object-storage-s3'

export * from './object-storage-s3'

let objectStorage: ReturnType<typeof createObjectStorage> | undefined

export function useObjectStorage(): ReturnType<typeof createObjectStorage> {
  if (!objectStorage) {
    const config = useRuntimeConfig()
    objectStorage = createObjectStorage({
      endpoint: config.objectStorage.endpoint,
      region: config.objectStorage.region,
      bucket: config.objectStorage.bucket,
      accessKeyId: config.objectStorage.accessKeyId,
      secretAccessKey: config.objectStorage.secretAccessKey,
    })
  }

  return objectStorage
}
