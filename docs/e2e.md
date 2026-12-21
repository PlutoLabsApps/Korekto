# E2E testing

Real-browser tests for the main user scenarios, run with Playwright against the dev server.
Phase 1 of issue #18 covered the auth, locale and mobile-shell behaviour; phase 2
(`scenario.spec.ts`) proves the full v0.1.0 main scenario — registration → class → join →
assignment → upload → assign — including authorization and failure paths.

## Running

```bash
docker compose up -d db # PostgreSQL on 5432
npx playwright install chromium # once, if the browser is missing
npm run test:e2e # starts the dev server on 3020 and the S3 stub on 3011 when needed
npm run test:e2e:ui # UI mode
```

The `webServer` array in `playwright.config.ts` boots two processes:

1. `tests/e2e/support/s3-stub.mjs` — an in-memory HTTPS S3 stand-in on port 3011 with a
   self-signed cert committed next to it; the dev server trusts it through
   `NODE_EXTRA_CA_CERTS`, which the config wires into the dev server's env.
2. `npm run dev` on port 3020 with `NUXT_PORT`, `NUXT_HOST=127.0.0.1`, `NUXT_DATABASE_URL`
   and object-storage env pointing at the stub (note: `nuxt dev` reads `NUXT_PORT`;
   `APP_PORT` only configures the Docker compose stacks). The config overrides every value
   it needs, so a clean clone needs **no** `.env` at all — without one it falls back to the
   compose defaults (`korekto`/`korekto` on `localhost:5432/korekto`).

Servers already listening on those ports are reused locally, so you can iterate against a warm
server. The S3 client addresses the bucket vhost-style (`forcePathStyle: false`): with the
endpoint `https://korekto.localhost:3011` it dials `korekto.korekto.localhost`, so the host
file needs both `korekto.localhost` and `korekto.korekto.localhost` pointing at 127.0.0.1 (the
CI job writes them; the committed cert carries both SANs). E2E is deliberately **not** part of
the six PR gates; run it on its own.

## Test data

Users are registered through the real register endpoint with unique synthetic emails
(`e2e-<timestamp>-<worker>-<n>-<role>@example.com`) per run. Classes, assignments and
submissions are created through the UI or the real API by the scenario spec; nothing is
seeded and nothing is cleaned up; the dev server applies pending migrations on startup.

`scenario.spec.ts` runs in serial mode: each test logs in as the synthetic teacher/student
created by the earlier steps and shares ids through module state, so a broken step cascades
and the trace points at the first failure.

## Layout and conventions

- `tests/e2e/helpers.ts`: `registerUser`, `login`, `logout`, `waitForApp` (waits for dev-mode
  hydration via Vue's `__vueParentComponent` tag on `main`), `trackErrors`/`expectNoErrors`
  (console, pageerror and requestfailed collectors with a noise filter), `primeLocale`,
  `uniqueEmail` and `BASE_URL` (used to build extra browser contexts).
- `tests/e2e/support/`: the S3 stub script and its test-only self-signed cert.
- Two projects run the same specs: `desktop` (1440×900) and `mobile` (390×844, touch). A
  spec opts out of a project with `test.skip(testInfo.project.name === '…')`.
- Every spec wraps itself in `trackErrors` + `expectNoErrors`. Intentional API failures on
  failure paths pass their status as extra noise, e.g. `trackErrors(page, [/status of 401/])`.
- Prefer the `data-*` hooks (`data-logout`, `data-login-form`, `data-app-sidebar`,
  `data-bottom-nav`, `data-dashboard-stats`, `data-invite-card`, …) over locale-dependent
  text for selectors.
- Pages can host several **closed** `<dialog>` elements (upload, edit, confirm dialogs are
  always mounted); target the open one with `dialog:visible`. Some hooks exist twice per page
  (the join-code switch also lives in `EditClassDialog`) — scope them, e.g.
  `[data-invite-card] [data-toggle-join-code]`.
- The dev error-overlay badge floats over the bottom-right corner; clicks there need
  `dispatchEvent('click')` (see `mobile-auth.spec.ts`).
- The locale cookie `korekto_locale` pins the language; `primeLocale` sets it because
  Playwright browsers send `Accept-Language: en-US`, which would otherwise win detection
  over the `cs` default.
- `tsconfig.e2e.json`, referenced from the root `tsconfig.json`, keeps `playwright.config.ts`
  and `tests/e2e` inside `nuxt typecheck`.

## CI

`.github/workflows/ci.yml` runs the suite in an `e2e` job **after** the `check` job (the six
gates), so browser time is only spent on green code. The job provides a `postgres:18-alpine`
service, installs Chromium with `npx playwright install --with-deps chromium`, adds the
`127.0.0.1 korekto.localhost korekto.korekto.localhost` hosts entries for the vhost-style S3
client and runs
`npm run test:e2e`; the Playwright HTML report and failure traces are uploaded as an artifact.

## Adding scenarios

Add a spec under `tests/e2e/`, reuse the helpers, and declare not-yet-buildable steps as
`test.fixme('… — needs <feature> (<branch>)', async () => {})` so the dependency is visible
in the test output. Multi-step flows belong in one serial spec file with shared module state
instead of one spec per step — see `tests/e2e/scenario.spec.ts`.
