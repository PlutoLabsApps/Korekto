import { createHash } from 'node:crypto'
import type { SubmissionFileMimeType } from '../../shared/utils/submissions'

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte)
}

// Magic bytes are authoritative; the declared MIME type is only a hint (contract §5).
export function detectSubmissionFileMime(bytes: Uint8Array): SubmissionFileMimeType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes.subarray(8, 12), [0x57, 0x45, 0x42, 0x50])
  ) {
    return 'image/webp'
  }
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf'
  return null
}

export function submissionFileSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}
