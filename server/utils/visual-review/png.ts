import { deflateSync, inflateSync } from 'node:zlib'

export interface DecodedPng {
  width: number
  height: number
  pixels: Uint8Array
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export const MAX_PNG_DIMENSION = 8192
export const MAX_PNG_PIXELS = 16_777_216

function assertPngDimensionsWithinLimits(width: number, height: number): void {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_PNG_DIMENSION ||
    height > MAX_PNG_DIMENSION ||
    width * height > MAX_PNG_PIXELS
  ) {
    throw new Error('PNG dimensions exceed supported limits')
  }
}

function paethPredictor(left: number, up: number, upperLeft: number): number {
  const p = left + up - upperLeft
  const pa = Math.abs(p - left)
  const pb = Math.abs(p - up)
  const pc = Math.abs(p - upperLeft)
  if (pa <= pb && pa <= pc) return left
  if (pb <= pc) return up
  return upperLeft
}

function decodeScanlines(
  raw: Uint8Array,
  width: number,
  height: number,
  channels: number,
): Uint8Array {
  assertPngDimensionsWithinLimits(width, height)
  const rowBytes = width * channels
  if (raw.length < height * (rowBytes + 1) || raw.length > height * (rowBytes + 1)) {
    throw new Error('Truncated PNG image data')
  }
  const pixels = new Uint8Array(width * height * channels)
  let offset = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[offset] ?? 0
    offset += 1
    if (filter > 4) throw new Error('Unsupported PNG filter')
    const rowStart = y * rowBytes
    const prevRowStart = (y - 1) * rowBytes
    for (let x = 0; x < rowBytes; x++) {
      const value = raw[offset] ?? 0
      offset += 1
      const left = x >= channels ? (pixels[rowStart + x - channels] ?? 0) : 0
      const up = y > 0 ? (pixels[prevRowStart + x] ?? 0) : 0
      const upperLeft = x >= channels && y > 0 ? (pixels[prevRowStart + x - channels] ?? 0) : 0
      let reconstructed: number
      switch (filter) {
        case 0:
          reconstructed = value
          break
        case 1:
          reconstructed = value + left
          break
        case 2:
          reconstructed = value + up
          break
        case 3:
          reconstructed = value + Math.floor((left + up) / 2)
          break
        case 4:
          reconstructed = value + paethPredictor(left, up, upperLeft)
          break
        default:
          reconstructed = value
      }
      pixels[rowStart + x] = reconstructed & 0xff
    }
  }
  return pixels
}

export function decodePng(data: Uint8Array): DecodedPng {
  if (data.length < 8 || PNG_SIGNATURE.some((byte, i) => data[i] !== byte)) {
    throw new Error('Not a PNG file')
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = -1
  let interlace = 0
  const idat: Uint8Array[] = []
  let palette: Uint8Array | null = null
  let transparency: Uint8Array | null = null
  while (offset + 8 <= data.length) {
    const length = view.getUint32(offset, false)
    const type = String.fromCharCode(...data.subarray(offset + 4, offset + 8))
    const chunkStart = offset + 8
    const chunkEnd = chunkStart + length
    if (chunkEnd > data.length) throw new Error('Truncated PNG chunk')
    if (type === 'IHDR') {
      width = view.getUint32(chunkStart, false)
      height = view.getUint32(chunkStart + 4, false)
      assertPngDimensionsWithinLimits(width, height)
      bitDepth = data[chunkStart + 8] ?? 0
      colorType = data[chunkStart + 9] ?? -1
      interlace = data[chunkStart + 12] ?? 1
    } else if (type === 'PLTE') {
      palette = new Uint8Array(data.subarray(chunkStart, chunkEnd))
    } else if (type === 'tRNS') {
      transparency = new Uint8Array(data.subarray(chunkStart, chunkEnd))
    } else if (type === 'IDAT') {
      idat.push(new Uint8Array(data.subarray(chunkStart, chunkEnd)))
    }
    offset = chunkEnd + 4
    if (type === 'IEND') break
  }
  if (!width || !height || colorType < 0) throw new Error('Missing PNG image header')
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error('Unsupported PNG encoding: only non-interlaced 8-bit images are supported')
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType]
  if (!channels) throw new Error('Unsupported PNG color type')
  if (colorType === 3 && !palette) throw new Error('Palette PNG without palette')
  if (idat.length === 0) throw new Error('PNG has no image data')
  const compressed = new Uint8Array(idat.reduce((n, chunk) => n + chunk.length, 0))
  let write = 0
  for (const chunk of idat) {
    compressed.set(chunk, write)
    write += chunk.length
  }
  const raw = inflateSync(compressed, {
    maxOutputLength: height * (width * channels + 1),
  })
  const decoded = decodeScanlines(raw, width, height, channels)
  const pixels = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const out = i * 4
    if (colorType === 0) {
      pixels[out] = decoded[i] ?? 0
      pixels[out + 1] = decoded[i] ?? 0
      pixels[out + 2] = decoded[i] ?? 0
      pixels[out + 3] = 255
    } else if (colorType === 2) {
      pixels[out] = decoded[i * 3] ?? 0
      pixels[out + 1] = decoded[i * 3 + 1] ?? 0
      pixels[out + 2] = decoded[i * 3 + 2] ?? 0
      pixels[out + 3] = 255
    } else if (colorType === 3) {
      const color = palette!.subarray((decoded[i] ?? 0) * 3, (decoded[i] ?? 0) * 3 + 3)
      pixels[out] = color[0] ?? 0
      pixels[out + 1] = color[1] ?? 0
      pixels[out + 2] = color[2] ?? 0
      pixels[out + 3] = transparency?.[decoded[i] ?? 0] ?? 255
    } else if (colorType === 4) {
      pixels[out] = decoded[i * 2] ?? 0
      pixels[out + 1] = decoded[i * 2] ?? 0
      pixels[out + 2] = decoded[i * 2] ?? 0
      pixels[out + 3] = decoded[i * 2 + 1] ?? 0
    } else {
      pixels[out] = decoded[i * 4] ?? 0
      pixels[out + 1] = decoded[i * 4 + 1] ?? 0
      pixels[out + 2] = decoded[i * 4 + 2] ?? 0
      pixels[out + 3] = decoded[i * 4 + 3] ?? 0
    }
  }
  return { width, height, pixels }
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = -1
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(0, data.length, false)
  out.set(
    [...type].map((c) => c.charCodeAt(0)),
    4,
  )
  out.set(data, 8)
  const crcInput = new Uint8Array(4 + data.length)
  crcInput.set(
    [...type].map((c) => c.charCodeAt(0)),
    0,
  )
  crcInput.set(data, 4)
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(
    out.length - 4,
    crc32(crcInput),
    false,
  )
  return out
}

export function encodePng(width: number, height: number, pixels: Uint8Array): Uint8Array {
  assertPngDimensionsWithinLimits(width, height)
  if (pixels.length !== width * height * 4) throw new Error('Invalid pixel buffer size')
  const header = new Uint8Array(13)
  new DataView(header.buffer, header.byteOffset, header.byteLength).setUint32(0, width, false)
  new DataView(header.buffer, header.byteOffset, header.byteLength).setUint32(4, height, false)
  header[8] = 8
  header[9] = 6
  const raw = new Uint8Array(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    raw.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  }
  const compressed = deflateSync(raw)
  const parts = [
    new Uint8Array(PNG_SIGNATURE),
    pngChunk('IHDR', header),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', new Uint8Array(0)),
  ]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
