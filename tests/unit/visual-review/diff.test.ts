import { describe, expect, it } from 'vitest'
import { computePixelDiff } from '../../../server/utils/visual-review/diff'
import { decodePng, encodePng } from '../../../server/utils/visual-review/png'

function image(
  width: number,
  height: number,
  pixel: (x: number, y: number) => [number, number, number, number],
): Uint8Array {
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y)
      const offset = (y * width + x) * 4
      pixels[offset] = r
      pixels[offset + 1] = g
      pixels[offset + 2] = b
      pixels[offset + 3] = a
    }
  }
  return encodePng(width, height, pixels)
}

describe('PNG codec', () => {
  it('round-trips RGBA pixels', () => {
    const png = image(2, 2, (x, y) => [x * 100, y * 100, 50, 255])
    const decoded = decodePng(png)
    expect(decoded.width).toBe(2)
    expect(decoded.height).toBe(2)
    expect(decoded.pixels[0]).toBe(0)
    expect(decoded.pixels[4]).toBe(100)
    expect(decoded.pixels[9]).toBe(100)
  })

  it('rejects non-PNG data', () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3, 4]))).toThrow()
  })
})

describe('computePixelDiff', () => {
  it('reports no difference for identical images', () => {
    const png = image(2, 2, () => [10, 20, 30, 255])
    const result = computePixelDiff(png, png)
    expect(result.differingPixels).toBe(0)
    expect(result.diffRatio).toBe(0)
    expect(result.width).toBe(2)
    expect(result.height).toBe(2)
  })

  it('ignores differences within tolerance', () => {
    const baseline = image(2, 1, () => [100, 100, 100, 255])
    const candidate = image(2, 1, () => [105, 100, 100, 255])
    expect(computePixelDiff(baseline, candidate).differingPixels).toBe(0)
  })

  it('counts differing pixels and marks them red in the overlay', () => {
    const baseline = image(2, 1, () => [0, 0, 0, 255])
    const candidate = image(2, 1, (x) => (x === 0 ? [255, 0, 0, 255] : [0, 0, 0, 255]))
    const result = computePixelDiff(baseline, candidate)
    expect(result.differingPixels).toBe(1)
    expect(result.diffRatio).toBe(0.5)
    const overlay = decodePng(result.diffPng)
    expect(overlay.pixels[0]).toBe(255)
    expect(overlay.pixels[1]).toBe(0)
    expect(overlay.pixels[4]).toBe(0)
  })

  it('flags dimension mismatches as a full difference', () => {
    const baseline = image(1, 1, () => [0, 0, 0, 255])
    const candidate = image(2, 1, () => [0, 0, 0, 255])
    const result = computePixelDiff(baseline, candidate)
    expect(result.diffRatio).toBe(1)
    expect(result.differingPixels).toBeGreaterThan(0)
  })
})
