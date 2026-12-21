// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  copyMissingOcrCoreAssets,
  missingOcrRuntimeFiles,
  ocrCoreAssetFiles,
  ocrCoreGlueFiles,
  requiredOcrRuntimeFiles,
} from '../../scripts/prepare-ocr-bundle'

function writeFiles(base: string, files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const target = join(base, relative)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
}

describe('ocrCoreAssetFiles', () => {
  let folder: string

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'korekto-ocr-assets-'))
  })

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  it('returns only the wasm assets, sorted', () => {
    writeFiles(folder, {
      'tesseract-core-simd.wasm': 'binary',
      'tesseract-core-lstm.wasm': 'binary',
      'tesseract-core-simd.js': 'glue',
      'README.md': 'docs',
    })

    expect(ocrCoreAssetFiles(folder)).toEqual([
      'tesseract-core-lstm.wasm',
      'tesseract-core-simd.wasm',
    ])
  })
})

describe('ocrCoreGlueFiles', () => {
  let folder: string

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'korekto-ocr-glue-'))
  })

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  it('keeps the plain cores and drops the embedded wasm variants', () => {
    writeFiles(folder, {
      'tesseract-core.js': 'glue',
      'tesseract-core-lstm.js': 'glue',
      'tesseract-core-lstm.wasm.js': 'embedded',
      'tesseract-core-lstm.wasm': 'binary',
      'package.json': '{}',
    })

    expect(ocrCoreGlueFiles(folder)).toEqual(['tesseract-core-lstm.js', 'tesseract-core.js'])
  })
})

describe('copyMissingOcrCoreAssets', () => {
  let source: string
  let target: string

  beforeEach(() => {
    source = mkdtempSync(join(tmpdir(), 'korekto-ocr-source-'))
    target = mkdtempSync(join(tmpdir(), 'korekto-ocr-target-'))
    writeFiles(source, {
      'tesseract-core-simd.wasm': 'binary',
      'tesseract-core-lstm.wasm': 'binary',
      'tesseract-core-simd.js': 'glue',
    })
  })

  afterEach(() => {
    rmSync(source, { recursive: true, force: true })
    rmSync(target, { recursive: true, force: true })
  })

  it('copies every wasm asset the target lacks', () => {
    expect(copyMissingOcrCoreAssets(source, target)).toEqual([
      'tesseract-core-lstm.wasm',
      'tesseract-core-simd.wasm',
    ])
    expect(readFileSync(join(target, 'tesseract-core-simd.wasm'), 'utf8')).toBe('binary')
  })

  it('is idempotent and keeps existing files untouched', () => {
    writeFiles(target, { 'tesseract-core-simd.wasm': 'kept' })

    expect(copyMissingOcrCoreAssets(source, target)).toEqual(['tesseract-core-lstm.wasm'])
    expect(readFileSync(join(target, 'tesseract-core-simd.wasm'), 'utf8')).toBe('kept')
  })
})

describe('requiredOcrRuntimeFiles', () => {
  let source: string

  beforeEach(() => {
    source = mkdtempSync(join(tmpdir(), 'korekto-ocr-required-'))
    writeFiles(source, {
      'tesseract-core.js': 'glue',
      'tesseract-core-simd-lstm.js': 'glue',
      'tesseract-core-simd-lstm.wasm.js': 'embedded',
    })
  })

  afterEach(() => {
    rmSync(source, { recursive: true, force: true })
  })

  it('lists the engine seam, the worker script, every core and its wasm pair', () => {
    const required = requiredOcrRuntimeFiles(source)

    expect(required).toContain('tesseract.js/src/index.js')
    expect(required).toContain('tesseract.js/src/worker-script/node/index.js')
    expect(required).toContain(join('tesseract.js-core', 'tesseract-core.js'))
    expect(required).toContain(join('tesseract.js-core', 'tesseract-core.wasm'))
    expect(required).toContain(join('tesseract.js-core', 'tesseract-core-simd-lstm.wasm'))
    expect(required).toContain('regenerator-runtime/runtime.js')
    expect(required).not.toContain(join('tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'))
  })
})

describe('missingOcrRuntimeFiles', () => {
  let source: string
  let outputNodeModules: string

  beforeEach(() => {
    source = mkdtempSync(join(tmpdir(), 'korekto-ocr-missing-src-'))
    outputNodeModules = mkdtempSync(join(tmpdir(), 'korekto-ocr-missing-out-'))
    writeFiles(source, {
      'tesseract-core-simd.js': 'glue',
      'tesseract-core-simd.wasm': 'binary',
    })
  })

  afterEach(() => {
    rmSync(source, { recursive: true, force: true })
    rmSync(outputNodeModules, { recursive: true, force: true })
  })

  it('reports nothing for a complete output tree', () => {
    writeFiles(
      outputNodeModules,
      Object.fromEntries(requiredOcrRuntimeFiles(source).map((file) => [file, 'x'])),
    )

    expect(missingOcrRuntimeFiles(outputNodeModules, source)).toEqual([])
  })

  it('reports every absent file', () => {
    expect(missingOcrRuntimeFiles(outputNodeModules, source)).toEqual(
      requiredOcrRuntimeFiles(source),
    )
  })
})
