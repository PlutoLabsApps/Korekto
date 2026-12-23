import { VISUAL_REVIEW_DIFF_TOLERANCE } from '../../../shared/utils/visual-review'
import { decodePng, encodePng } from './png'

export interface PixelDiffResult {
  differingPixels: number
  diffRatio: number
  width: number
  height: number
  dimensionMismatch: boolean
  diffPng: Uint8Array
}

function isDiffering(a: Uint8Array, b: Uint8Array, index: number): boolean {
  return (
    Math.abs((a[index] ?? 0) - (b[index] ?? 0)) > VISUAL_REVIEW_DIFF_TOLERANCE ||
    Math.abs((a[index + 1] ?? 0) - (b[index + 1] ?? 0)) > VISUAL_REVIEW_DIFF_TOLERANCE ||
    Math.abs((a[index + 2] ?? 0) - (b[index + 2] ?? 0)) > VISUAL_REVIEW_DIFF_TOLERANCE ||
    Math.abs((a[index + 3] ?? 0) - (b[index + 3] ?? 0)) > VISUAL_REVIEW_DIFF_TOLERANCE
  )
}

export function computePixelDiff(baseline: Uint8Array, candidate: Uint8Array): PixelDiffResult {
  const baselineImage = decodePng(baseline)
  const candidateImage = decodePng(candidate)
  if (
    baselineImage.width !== candidateImage.width ||
    baselineImage.height !== candidateImage.height
  ) {
    const width = candidateImage.width
    const height = candidateImage.height
    const overlay = new Uint8Array(width * height * 4)
    for (let i = 0; i < width * height; i++) {
      overlay[i * 4] = 255
      overlay[i * 4 + 1] = 0
      overlay[i * 4 + 2] = 0
      overlay[i * 4 + 3] = 255
    }
    return {
      differingPixels: candidateImage.width * candidateImage.height,
      diffRatio: 1,
      width,
      height,
      dimensionMismatch: true,
      diffPng: encodePng(width, height, overlay),
    }
  }
  const { width, height } = candidateImage
  let differingPixels = 0
  const overlay = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const index = i * 4
    if (isDiffering(baselineImage.pixels, candidateImage.pixels, index)) {
      differingPixels++
      overlay[index] = 255
      overlay[index + 1] = 0
      overlay[index + 2] = 0
      overlay[index + 3] = 255
    } else {
      overlay[index] = Math.floor((candidateImage.pixels[index] ?? 0) * 0.35)
      overlay[index + 1] = Math.floor((candidateImage.pixels[index + 1] ?? 0) * 0.35)
      overlay[index + 2] = Math.floor((candidateImage.pixels[index + 2] ?? 0) * 0.35)
      overlay[index + 3] = candidateImage.pixels[index + 3] ?? 0
    }
  }
  return {
    differingPixels,
    diffRatio: differingPixels / (width * height),
    width,
    height,
    dimensionMismatch: false,
    diffPng: encodePng(width, height, overlay),
  }
}
