import { describe, expect, it } from 'vitest'
import { deflateSync } from 'node:zlib'
import { computePixelDiff } from '../../../server/utils/visual-review/diff'
import { decodePng, encodePng } from '../../../server/utils/visual-review/png'

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(0, data.length, false)
  out.set(
    [...type].map((c) => c.charCodeAt(0)),
    4,
  )
  out.set(data, 8)
  return out
}

function pngWithOversizedIdat(): Uint8Array {
  const header = new Uint8Array(13)
  new DataView(header.buffer, header.byteOffset, header.byteLength).setUint32(0, 2, false)
  new DataView(header.buffer, header.byteOffset, header.byteLength).setUint32(4, 2, false)
  header[8] = 8
  header[9] = 6
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(new Uint8Array(64))),
    chunk('IEND', new Uint8Array(0)),
  ]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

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

  it('rejects PNGs whose IDAT decompresses beyond the declared image size', () => {
    expect(() => decodePng(pngWithOversizedIdat())).toThrow()
  })

  it('rejects PNGs whose IHDR declares excessive dimensions', () => {
    const png = new Uint8Array(8 + 8 + 13 + 4)
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
    const view = new DataView(png.buffer)
    view.setUint32(8, 13, false)
    png.set([0x49, 0x48, 0x44, 0x52], 12)
    view.setUint32(16, 10000, false)
    view.setUint32(20, 10000, false)
    png[24] = 8
    png[25] = 6
    expect(() => decodePng(png)).toThrow()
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

  it('flags dimension mismatches as a full difference, capped at candidate pixels', () => {
    const baseline = image(1, 1, () => [0, 0, 0, 255])
    const candidate = image(2, 1, () => [0, 0, 0, 255])
    const result = computePixelDiff(baseline, candidate)
    expect(result.diffRatio).toBe(1)
    expect(result.differingPixels).toBe(2)
    expect(result.dimensionMismatch).toBe(true)
  })

  it('caps dimension-mismatch differingPixels when the baseline is larger', () => {
    const baseline = image(2, 1, () => [0, 0, 0, 255])
    const candidate = image(1, 1, () => [0, 0, 0, 255])
    const result = computePixelDiff(baseline, candidate)
    expect(result.diffRatio).toBe(1)
    expect(result.differingPixels).toBe(1)
    expect(result.dimensionMismatch).toBe(true)
  })
})
