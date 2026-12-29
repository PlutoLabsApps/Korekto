import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const AI_PDF_MAX_PAGES = 20

// OpenAI-compatible chat completions take image parts; rasterize in a private
// temp directory that is always removed afterwards.
export async function rasterizePdfPages(
  pdfBytes: Uint8Array,
  maxPages = AI_PDF_MAX_PAGES,
): Promise<Uint8Array[]> {
  const dir = await mkdtemp(join(tmpdir(), 'korekto-ai-pdf-'))
  try {
    const inputPath = join(dir, 'input.pdf')
    await writeFile(inputPath, pdfBytes)
    await execFileAsync(
      'pdftoppm',
      ['-png', '-r', '150', '-l', String(maxPages), inputPath, join(dir, 'page')],
      { timeout: 60_000, maxBuffer: 16 * 1024 * 1024 },
    )
    const names = (await readdir(dir))
      .filter((name) => name.startsWith('page-') && name.endsWith('.png'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    return Promise.all(names.map(async (name) => new Uint8Array(await readFile(join(dir, name)))))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
