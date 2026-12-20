# E2E testing

Real-browser tests for the main user scenarios, run with Playwright against the dev server.
Phase 1 of issue #18 covers the auth, locale and mobile-shell behaviour; the remaining
scenario pieces are declared as `test.fixme` markers so the gap stays visible.

## Running

```bash
docker compose up -d db # PostgreSQL on 5432
npx playwright install chromium # once, if the browser is missing
npm run test:e2e # starts the dev server on port 3020 when needed
npm run test:e2e:ui # UI mode
```

`webServer` in `playwright.config.ts` runs `npm run dev` with `NUXT_PORT=3020` and
`NUXT_DATABASE_URL` (note: `nuxt dev` reads `NUXT_PORT`; `APP_PORT` only configures the
Docker compose stacks). A server already listening on 3020 is reused locally, so you can
iterate against a warm server. E2E is deliberately **not** part of the six PR gates; run
it on its own.

## Test data

Users are registered through the real register endpoint with unique synthetic emails
(`e2e-<timestamp>-<n>-<role>@example.com`) per run. Nothing is seeded and nothing is
cleaned up; the dev server applies pending migrations on startup.

## Layout and conventions

- `tests/e2e/helpers.ts`: `registerUser`, `login`, `logout`, `waitForApp` (waits for dev-mode
  hydration via Vue's `__vueParentComponent` tag on `main`), `trackErrors`/`expectNoErrors`
  (console, pageerror and requestfailed collectors with a noise filter), `primeLocale` and
  `uniqueEmail`.
- Two projects run the same specs: `desktop` (1440×900) and `mobile` (390×844, touch). A
  spec opts out of a project with `test.skip(testInfo.project.name === '…')`.
- Every spec wraps itself in `trackErrors` + `expectNoErrors`. Intentional API failures on
  failure paths pass their status as extra noise, e.g. `trackErrors(page, [/status of 401/])`.
- Prefer the `data-*` hooks (`data-logout`, `data-login-form`, `data-app-sidebar`,
  `data-bottom-nav`, `data-dashboard-stats`, …) over locale-dependent text for selectors.
- The locale cookie `korekto_locale` pins the language; `primeLocale` sets it because
  Playwright browsers send `Accept-Language: en-US`, which would otherwise win detection
  over the `cs` default.
- `tsconfig.e2e.json`, referenced from the root `tsconfig.json`, keeps `playwright.config.ts`
  and `tests/e2e` inside `nuxt typecheck`.

## Adding scenarios

Add a spec under `tests/e2e/`, reuse the helpers, and declare not-yet-buildable steps as
`test.fixme('… — needs <feature> (<branch>)', async () => {})` so the dependency is visible
in the test output. See `tests/e2e/scenario.spec.ts` for the outstanding issue #18 pieces.
