import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

// Generates a CycloneDX 1.5 SBOM from package-lock.json. The lockfile is the
// authoritative inventory of what `npm ci` installs; no package is fetched
// or executed to build this document. Output is uploaded as a CI artifact
// only and is never committed.

const HASH_ALGORITHMS = {
  sha512: 'SHA-512',
  sha256: 'SHA-256',
  sha1: 'SHA-1',
}

function extractPackageName(key) {
  const marker = 'node_modules/'
  const index = key.lastIndexOf(marker)
  if (index === -1) {
    return null
  }
  return key.slice(index + marker.length)
}

function toPurl(name, version) {
  const encodedName = name.startsWith('@') ? `%40${name.slice(1)}` : name
  return `pkg:npm/${encodedName}@${version}`
}

function main() {
  const inputPath = process.argv[2] ?? 'package-lock.json'
  const outputPath = process.argv[3] ?? 'sbom.cdx.json'

  let lockfile
  try {
    lockfile = JSON.parse(readFileSync(inputPath, 'utf8'))
  } catch {
    console.error(`SBOM generation: could not read or parse ${inputPath}.`)
    process.exit(1)
  }

  const packages = lockfile?.packages
  if (!packages || typeof packages !== 'object') {
    console.error('SBOM generation: lockfile has no package inventory.')
    process.exit(1)
  }

  const components = []
  for (const [key, entry] of Object.entries(packages)) {
    if (key === '' || !entry || typeof entry.version !== 'string') {
      continue
    }
    const name = extractPackageName(key)
    if (!name) {
      continue
    }

    const component = {
      type: 'library',
      name,
      version: entry.version,
      purl: toPurl(name, entry.version),
      scope: entry.dev === true || entry.devOptional === true ? 'optional' : 'required',
    }

    if (typeof entry.integrity === 'string') {
      const [algorithm, value] = entry.integrity.split('-', 2)
      if (algorithm && value && HASH_ALGORITHMS[algorithm]) {
        component.hashes = [{ alg: HASH_ALGORITHMS[algorithm], value }]
      }
    }

    if (typeof entry.license === 'string' && entry.license.length > 0) {
      component.licenses = [{ license: { name: entry.license } }]
    }

    components.push(component)
  }

  if (components.length === 0) {
    console.error('SBOM generation: no installable packages found in the lockfile.')
    process.exit(1)
  }

  const root = packages[''] ?? {}
  const sbom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: `urn:uuid:${randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      component: {
        type: 'application',
        name: typeof root.name === 'string' ? root.name : 'korekto',
        version: typeof root.version === 'string' ? root.version : 'unknown',
      },
    },
    components,
  }

  writeFileSync(outputPath, `${JSON.stringify(sbom, null, 2)}\n`)
  console.log(`SBOM generation: wrote ${components.length} components to ${outputPath}.`)
}

main()
