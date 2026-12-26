# Visual review (dev)

Dev-only review surface for UI-test screenshots. Pipeline runs upload screenshots
to the Hetzner `ui-tests` bucket; this feature indexes those runs in the
database, compares a new run against the previous run's screenshots for the same
test, and lets a teacher approve or reject the visual change. Screenshots are
only ever served through a server-side proxy keyed by database record — never
through raw object keys.

## Research: existing visual review tools

All surveyed tools share one loop: capture → compare against a baseline →
diff overlay → human decision (approve / reject / needs work). They differ in
where baselines live, who renders the screenshot, and whether the review is
governed.

- **Chromatic** (Storybook) — hosted visual testing for component stories.
  Screenshots are rendered in Chromatic's cloud, diffed against a baseline from
  a previous build, and reviewed/approved in a hosted UI, typically on the
  pull request. Strongest when visual coverage starts from a component library.
- **Percy** (BrowserStack) — hosted visual testing integrated with test
  frameworks; captures snapshots in CI, diffs against baselines, and provides a
  review dashboard with approve/reject workflows. Cross-browser, managed
  storage and comparison.
- **Argos** — open-source visual testing platform with a hosted option.
  Screenshots captured in the user's own CI are uploaded, compared against a
  centralized baseline selected from history, and reviewed/approved, often
  directly in the pull request. Explicitly a _governed_ workflow: every visual
  surface is a contract that changes only by approval.
- **BackstopJS** — self-hosted, Node.js visual regression tool. Captures
  screenshots of configured URLs/viewports with headless Chrome, compares
  pixel-by-pixel against reference images with a configurable mismatch
  threshold, and emits an HTML report with side-by-side views and a diff
  overlay (changed pixels highlighted). Baselines are promoted explicitly
  (`backstop approve`).
- **Playwright `toHaveScreenshot()`** — built-in screenshot comparison:
  first run stores a baseline, later runs diff pixel-by-pixel against it and
  fail above a threshold, generating a diff image. Baselines are stored
  per-OS/browser and live in the repository unless a service (Percy, Argos,
  Chromatic) is layered on top.

Korekto's pipeline captures screenshots in its own CI (Playwright) and stores
them in its own bucket, so the hosted-cloud models do not fit. The design
below follows the Argos/BackstopJS shape — self-hosted, explicit approval,
diff overlay — adapted to Korekto's stack: the review UI is a dev-only page in
this app, decisions are persisted in the application database, and the pixel
diff is computed server-side.

## Design

### Data model

- `visual_review_runs` — one pipeline run: label, commit SHA, source
  (`ci`/`manual`/`import`), creation time.
- `visual_review_screenshots` — one screenshot in a run: `test_id` (stable
  test identifier, e.g. `auth/login`), `object_key` in the `ui-tests` bucket,
  SHA-256, size, dimensions. Unique per `(run_id, test_id)`.
- `visual_review_approvals` — append-only audit trail: screenshot, run,
  actor, decision (`approved` / `rejected` / `needs_changes`), optional
  reason, timestamp. The latest decision per screenshot drives the UI; the
  full history is retained. When a run or screenshot is deleted, the
  approval row survives with its run/screenshot references nullified.
- `visual_review_comparisons` — persisted pixel-diff metrics for a
  baseline/candidate pair: differing pixel count, diff ratio, dimensions.

### Baseline selection

For a candidate screenshot, the baseline is the most recent screenshot with
the same `test_id` from a different run whose latest human decision is
`approved`. Requests that name a baseline explicitly are checked the same
way. A screenshot whose latest decision is `rejected`, `needs_changes`, or
absent is never used as a baseline, and candidates never use screenshots
from their own run or from later runs. When several runs share a timestamp,
selection falls back to the screenshot id as a deterministic tie-breaker.
Comparisons with no approved earlier run are reported as "no baseline".

### Pixel diff

The server decodes both PNGs (no third-party image dependency) and compares
pixels with a small per-channel tolerance to absorb anti-aliasing noise.
Changed pixels are counted and rendered into a diff overlay PNG (changed
pixels highlighted in red on a dimmed copy of the candidate). Diff images are
generated on demand by the server and never stored. Dimension mismatches are
reported as a distinct `dimensionMismatch` signal with `diffRatio` 1 and
`differingPixels` capped at the candidate's pixel count, so stored metrics
stay comparable. PNG decoding rejects images whose declared dimensions
exceed 8192px in either axis or 16,777,216 pixels total, before allocating
decoded buffers.

### Access control

- Disabled by default and never available in production: the guard refuses
  when `NODE_ENV=production`, even if `NUXT_VISUAL_REVIEW_ENABLED=true` and a
  `ui-tests` bucket (`NUXT_VISUAL_REVIEW_BUCKET`) are both supplied. Outside
  production it is enabled only by explicit operator opt-in with both of those
  set.
- Every API endpoint additionally requires an authenticated teacher
  (`requireRole(event, 'teacher')`) and answers 404 while disabled.
- The page is gated by a route middleware (`app/middleware/visual-review.ts`)
  that probes the gated runs API and redirects to the dashboard when the
  feature is unavailable; the page also renders a disabled-state message if a
  later request is refused.
- Screenshot bytes are served only through `GET /api/dev/visual-review/screenshots/:id/image`,
  which resolves the object key from the database record. Clients never see or
  supply raw bucket keys.

### Workflow

1. CI (or a manual import) uploads screenshots to `ui-tests` under
   `screenshots/<run-id>/<test-id>.png` and registers the run via
   `POST /api/dev/visual-review/runs`.
2. A reviewer opens `/dev/visual-review`, picks a run, and sees each
   screenshot with its baseline comparison (metrics + diff overlay).
3. The reviewer approves, rejects, or marks the screenshot as needing
   changes, with an optional reason. The decision is written to the audit
   trail and is visible to other reviewers.

## Configuration

| Variable                     | Default   | Meaning                                                    |
| ---------------------------- | --------- | ---------------------------------------------------------- |
| `NUXT_VISUAL_REVIEW_ENABLED` | `false`   | Master switch. Default off; never effective in production. |
| `NUXT_VISUAL_REVIEW_BUCKET`  | _(empty)_ | `ui-tests` bucket name. Required when enabled.             |

Object-storage endpoint, region and credentials are reused from the main
`NUXT_OBJECT_STORAGE_*` settings; only the bucket differs.

## API

All under `/api/dev/visual-review`, teacher-only, 404 while disabled:

- `GET /runs` — run list with screenshot counts and decision summaries.
- `POST /runs` — register a run with its screenshot references.
- `GET /runs/:runId` — run detail: screenshots, latest decisions, baseline
  pointers.
- `DELETE /runs/:runId` — delete a run. Screenshot objects are removed first
  (with bounded retries); if object cleanup ultimately fails the run is not
  deleted, so the deletion can be retried. Deleting the run cascades
  screenshots and comparisons, but approval audit rows are retained with
  their run/screenshot references nullified.
- `GET /screenshots/:screenshotId/image` — proxied screenshot bytes.
- `POST /screenshots/:screenshotId/decision` — record an approval decision.
- `POST /comparisons` — compute and persist a baseline/candidate diff
  (baseline inferred from history when omitted).
- `GET /comparisons/:comparisonId` — stored diff metrics.
- `GET /comparisons/:comparisonId/image` — generated diff overlay PNG.
