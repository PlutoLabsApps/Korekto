import { appendFileSync, readFileSync } from 'node:fs'

// Packages whose high-severity findings are allowlisted. Only `tar` qualifies:
// it is a transitive, build-time dependency (@vercel/nft -> @mapbox/node-pre-gyp
// -> tar ^7.4.0) with no fix inside the pinned major; a fix requires an
// upstream bump to tar >= 8. See docs/security-scanning.md.
const ALLOWLISTED_HIGH_PACKAGES = new Set(['tar'])
// After this date the allowlist lapses and any `tar` high finding fails CI.
const ALLOWLIST_EXPIRY = '2027-03-31'
// Moderate findings never fail CI, but growth above this baseline is flagged
// prominently in the run summary. Baseline is the count on the lockfile when
// this policy was introduced (2026-12-26).
const MODERATE_BASELINE = 17

function fail(message) {
  console.error(`::error::${message}`)
  process.exit(1)
}

function main() {
  const auditPath = process.argv[2]
  if (!auditPath) {
    console.error('Usage: node .github/scripts/vuln-policy.mjs <npm-audit-json>')
    process.exit(2)
  }

  let audit
  try {
    audit = JSON.parse(readFileSync(auditPath, 'utf8'))
  } catch {
    fail('Vulnerability policy: could not read or parse the npm audit report; failing closed.')
  }

  const vulnerabilities = audit?.vulnerabilities
  if (!vulnerabilities || typeof vulnerabilities !== 'object' || Array.isArray(vulnerabilities)) {
    fail('Vulnerability policy: npm audit report has no vulnerability data; failing closed.')
  }

  let critical = 0
  let high = 0
  let moderate = 0
  let low = 0
  const highPackages = new Set()

  for (const [packageName, entry] of Object.entries(vulnerabilities)) {
    if (entry?.severity === 'critical') {
      critical++
    } else if (entry?.severity === 'high') {
      high++
      highPackages.add(packageName)
    } else if (entry?.severity === 'moderate') {
      moderate++
    } else if (entry?.severity === 'low') {
      low++
    }
  }

  const allowlistActive = Date.now() <= new Date(`${ALLOWLIST_EXPIRY}T23:59:59Z`).getTime()
  const blockingHigh = [...highPackages].filter(
    (packageName) => !allowlistActive || !ALLOWLISTED_HIGH_PACKAGES.has(packageName),
  )

  if (critical > 0) {
    fail(
      `Vulnerability policy: ${critical} critical finding(s) must be fixed before this can pass.`,
    )
  }
  if (blockingHigh.length > 0) {
    fail(
      `Vulnerability policy: high-severity finding(s) in ${blockingHigh.join(', ')} are not allowlisted. ` +
        'Fix the dependency or, if a fix is unavailable upstream, open a tracked exception instead of merging.',
    )
  }

  const summaryLines = [
    '## Dependency vulnerability scan',
    '',
    `| Severity | Count | Policy |`,
    `| --- | ---: | --- |`,
    `| critical | ${critical} | fail |`,
    `| high | ${high} | fail, except allowlisted ${[...ALLOWLISTED_HIGH_PACKAGES].join(', ')} until ${ALLOWLIST_EXPIRY} |`,
    `| moderate | ${moderate} | warn only (baseline ${MODERATE_BASELINE}) |`,
    `| low / info | ${low} | report only |`,
  ]
  if (highPackages.size > 0) {
    summaryLines.push(
      '',
      `Allowlisted high-severity package(s) present: ${[...highPackages].join(', ')}. ` +
        'Remediation is tracked in docs/security-scanning.md.',
    )
  }
  if (moderate > MODERATE_BASELINE) {
    summaryLines.push(
      '',
      `Moderate findings (${moderate}) exceed the documented baseline (${MODERATE_BASELINE}); open a remediation issue and fix in the next dependency update.`,
    )
  }
  summaryLines.push(
    '',
    'Full report: `npm-audit.json` and `sbom.cdx.json` in the `sbom-and-audit` artifact (30 days).',
  )

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryLines.join('\n')}\n`)
  }

  if (high > 0) {
    console.log(
      `::warning::Vulnerability policy: ${high} high-severity finding(s) in allowlisted package(s) ${[...highPackages].join(', ')}; see docs/security-scanning.md.`,
    )
  }
  if (moderate > 0) {
    console.log(
      `::warning::Vulnerability policy: ${moderate} moderate finding(s) reported; see the sbom-and-audit artifact and docs/security-scanning.md.`,
    )
  }
  if (low > 0) {
    console.log(`::warning::Vulnerability policy: ${low} low-severity finding(s) reported.`)
  }

  console.log(
    `Vulnerability policy: critical=${critical}, high=${high} (allowlisted), moderate=${moderate}, low=${low}. No blocking findings.`,
  )
}

main()
