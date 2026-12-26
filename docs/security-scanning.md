# Dependency vulnerability scanning

CI (`.github/workflows/ci.yml`, `check` job) scans the dependency tree on every
push to `main`/`development` and on every pull request. This document defines
what fails, what only warns, and what to do when a scan reports a problem.

## What CI does

1. `npm audit --audit-level=critical` — unchanged hard gate. Any critical
   finding fails the run.
2. `npm audit --json` — a full audit report is collected into `npm-audit.json`.
   This step does not fail on its own; the policy gate below decides.
3. An SBOM is generated from `package-lock.json` by
   `.github/scripts/generate-sbom.mjs` (CycloneDX 1.5, `sbom.cdx.json`).
4. `npm-audit.json` and `sbom.cdx.json` are uploaded as the `sbom-and-audit`
   artifact, retained for 30 days, even if a later step fails.
5. `.github/scripts/vuln-policy.mjs` enforces the tiered policy in the table
   below against the collected audit report. It fails closed: a missing or
   unparseable report fails the run.

The SBOM is generated locally from the lockfile only; no package is fetched or
executed. It is an evidence artifact for triage and release review, never a
committed file.

## Thresholds

| Severity                       | Policy                                 | Effect on CI                                                                                                                                                                                                                                   |
| ------------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| critical                       | fail                                   | Run fails. Fix before merging; no exception path.                                                                                                                                                                                              |
| high                           | fail, except the `tar` allowlist below | Run fails for any other package. Fix or bump the vulnerable dependency; a fix that requires a breaking major change still needs a PR that carries the upgrade, not a waiver.                                                                   |
| moderate                       | warn only                              | Run stays green. A `::warning::` is emitted and the finding is recorded in the `sbom-and-audit` artifact. Growth above the baseline (17, the count on the lockfile when this policy was introduced) is flagged prominently in the run summary. |
| low / info                     | report only                            | Recorded in the artifact; no warning gate.                                                                                                                                                                                                     |
| missing / invalid audit report | fail closed                            | Run fails.                                                                                                                                                                                                                                     |

Moderate findings are not ignored: they must be triaged in the next dependency
update, and a PR that adds a new moderate finding must either fix it or link a
tracking issue. The baseline number is a tripwire for triage, not a quota —
fixing moderate findings lowers it, and the baseline should be lowered in the
same PR.

## Current allowlist: `tar` (high)

On the lockfile as of 2026-12-26 the scan reports 0 critical, 1 high, and 17
moderate. The single high is `tar@7.5.24`, a transitive build-time dependency
(`@vercel/nft` → `@mapbox/node-pre-gyp` → `tar ^7.4.0`). It is not a direct
dependency and is not used by the running application; it only runs while
installing native modules. There is no fix inside the pinned `^7.4.0` range —
remediation requires an upstream bump to `tar >= 8`.

That is why `tar` is the only allowlisted high-severity package, and only until
**2027-03-31**. After that date the allowlist lapses automatically and any
`tar` high finding fails CI, forcing the upstream bump (or removal of the
`@vercel/nft` / `node-pre-gyp` chain) instead of a silent extension. Do not
extend the date without a concrete upstream fix in hand.

## Remediation response

When a scan fails or warns:

1. **Critical or non-allowlisted high — block the merge.** Read the advisory
   links in the `npm-audit.json` artifact, identify the vulnerable package and
   the chain that pulls it in, and fix it with the smallest upgrade that
   removes the finding (`npm audit fix` only when it stays inside the pinned
   ranges; otherwise bump the direct dependency in a dedicated PR).
2. **Allowlisted `tar` high — track, do not waive.** The fix is upstream:
   `@vercel/nft` or `@mapbox/node-pre-gyp` must ship a `tar >= 8` dependency.
   Until then, monitor those releases; if the allowlist lapses, CI goes red
   until the chain is upgraded.
3. **Moderate — fix in the next dependency update.** Moderate findings in this
   tree are concentrated in framework/build tooling (`nuxt` and its
   `nitro`/`vite` server builders, `drizzle-kit` via `esbuild`, `esbuild`
   itself) and in test/tooling transitive dependencies. Upgrade the direct
   dependency to the first version whose audit is clean; where the only
   "fix" offered by `npm audit` is a downgrade, prefer staying on the
   maintained line and file a tracking issue instead of downgrading.
4. **Never silence the gate.** Do not raise the moderate baseline, extend the
   `tar` allowlist, or add a new allowlist entry without recording the reason,
   the upstream fix path, and an expiry date in this document and in
   `.github/scripts/vuln-policy.mjs`. Removing an entry once its fix has
   landed is part of the same PR as the upgrade.

## Local checks

```bash
npm audit --audit-level=critical   # must stay green
npm audit --json > npm-audit.json  # feeds the policy gate
node .github/scripts/vuln-policy.mjs npm-audit.json
node .github/scripts/generate-sbom.mjs package-lock.json sbom.cdx.json
```

The policy script exits non-zero on critical, non-allowlisted high, or an
unusable report. The SBOM script exits non-zero when the lockfile cannot be
parsed.
