import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUTPUT_SERVER_DIR = join('.output', 'server')

// Nitro's externals tracer (@vercel/nft) copies every statically reachable file
// of an externalized package, but the emscripten cores load their `.wasm`
// through `__dirname +` string concatenation, which the tracer cannot see.
// Copy those cores into the build output, then assert the whole OCR runtime
// set so a packaging regression fails the build instead of production OCR.
export function ocrCoreAssetFiles(sourceDir: string): string[] {
  return readdirSync(sourceDir)
    .filter((file) => file.endsWith('.wasm'))
    .sort()
}

export function ocrCoreGlueFiles(sourceDir: string): string[] {
  return readdirSync(sourceDir)
    .filter((file) => file.startsWith('tesseract-core') && file.endsWith('.js'))
    .filter((file) => !file.endsWith('.wasm.js'))
    .sort()
}

export function copyMissingOcrCoreAssets(sourceDir: string, targetDir: string): string[] {
  const copied: string[] = []
  for (const file of ocrCoreAssetFiles(sourceDir)) {
    const target = join(targetDir, file)
    if (existsSync(target)) continue
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(join(sourceDir, file), target)
    copied.push(file)
  }
  return copied
}

export function requiredOcrRuntimeFiles(sourceCoreDir: string): string[] {
  const glue = ocrCoreGlueFiles(sourceCoreDir)
  return [
    'tesseract.js/package.json',
    'tesseract.js/src/index.js',
    'tesseract.js/src/worker/node/spawnWorker.js',
    'tesseract.js/src/worker-script/index.js',
    'tesseract.js/src/worker-script/node/index.js',
    'tesseract.js-core/package.json',
    ...glue.map((file) => join('tesseract.js-core', file)),
    ...glue.map((file) => join('tesseract.js-core', file.replace(/\.js$/, '.wasm'))),
    'regenerator-runtime/runtime.js',
  ]
}

export function missingOcrRuntimeFiles(outputNodeModules: string, sourceCoreDir: string): string[] {
  return requiredOcrRuntimeFiles(sourceCoreDir).filter(
    (relative) => !existsSync(join(outputNodeModules, relative)),
  )
}

function main(): void {
  const outputServerDir = join(process.cwd(), OUTPUT_SERVER_DIR)
  const sourceCoreDir = join('node_modules', 'tesseract.js-core')

  if (!existsSync(outputServerDir)) {
    console.error(`✗ ${OUTPUT_SERVER_DIR} is missing — run \`npm run build\` first.`)
    process.exit(1)
  }
  if (!existsSync(sourceCoreDir)) {
    console.error('✗ node_modules/tesseract.js-core is missing — run `npm ci` first.')
    process.exit(1)
  }

  const outputNodeModules = join(outputServerDir, 'node_modules')
  const copied = copyMissingOcrCoreAssets(
    sourceCoreDir,
    join(outputNodeModules, 'tesseract.js-core'),
  )
  const missing = missingOcrRuntimeFiles(outputNodeModules, sourceCoreDir)

  if (missing.length) {
    console.error('✗ OCR runtime files are missing from the build output:')
    for (const file of missing) {
      console.error(`    ${file}`)
    }
    console.error()
    console.error('  Keep tesseract.js a literal import in server/utils/ocr/engine.ts so')
    console.error('  Nitro traces it into .output/server/node_modules.')
    process.exit(1)
  }

  const assets = copied.length ? ` (copied ${copied.length} core asset file(s))` : ''
  console.log(`✓ OCR runtime bundle is complete${assets}.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
