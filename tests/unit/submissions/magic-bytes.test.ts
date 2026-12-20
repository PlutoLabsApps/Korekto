import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  detectSubmissionFileMime,
  submissionFileSha256,
} from '../../../server/utils/submission-files'
import { syntheticJpeg, syntheticPdf, syntheticPng, syntheticWebp } from './helpers'

describe('detectSubmissionFileMime', () => {
  it('recognizes the four allowed formats by magic bytes', () => {
    expect(detectSubmissionFileMime(syntheticPng())).toBe('image/png')
    expect(detectSubmissionFileMime(syntheticJpeg())).toBe('image/jpeg')
    expect(detectSubmissionFileMime(syntheticPdf())).toBe('application/pdf')
    expect(detectSubmissionFileMime(syntheticWebp())).toBe('image/webp')
  })

  it('returns null for unknown or truncated content', () => {
    expect(detectSubmissionFileMime(Uint8Array.from([0x47, 0x49, 0x46, 0x38]))).toBeNull()
    expect(detectSubmissionFileMime(new Uint8Array(3))).toBeNull()
    // RIFF container without the WEBP form type at offset 8.
    expect(
      detectSubmissionFileMime(
        Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41, 0x56, 0x49, 0]),
      ),
    ).toBeNull()
  })
})

describe('submissionFileSha256', () => {
  it('hashes the exact bytes', () => {
    const bytes = syntheticPdf()
    expect(submissionFileSha256(bytes)).toBe(createHash('sha256').update(bytes).digest('hex'))
  })
})
