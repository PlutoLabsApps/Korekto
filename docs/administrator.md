# Administrator guide

This guide is for the administrator who installs, configures, deploys, and operates Korekto.
Following it, you should be able to take the application from a bare server to a running
deployment without further verbal instructions.

Developer-facing topics (schema changes, endpoint conventions, coding rules) live in the other
guides linked in [Further reading](#13-further-reading).

## 1. Supported versions

| Component               | Version                                | Source of truth                                         |
| ----------------------- | -------------------------------------- | ------------------------------------------------------- |
| Node.js                 | `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0` | `engines` in `package.json`                             |
| npm                     | 10.9.8                                 | `packageManager` in `package.json` (CI runs Node.js 22) |
| Docker Engine + Compose | Compose plugin ≥ 2.24.4                | `compose.prod.yaml` uses `!reset` overrides             |
| PostgreSQL              | 18 (`postgres:18-alpine`)              | `db` service in `compose.yaml`                          |
| Hetzner Object Storage  | S3-compatible API                      | `server/utils/object-storage.ts`                        |
| Server OS (production)  | Current Ubuntu LTS                     | [deployment.md](deployment.md)                          |

The deploy scripts on the server also need `curl` and `tar`.

## 2. Installation

There are two paths: Docker Compose (identical to what production runs) and plain Node.js.

### 2.1 Docker Compose (recommended)

1. Create the environment file. It is untracked (`.gitignore` excludes `.env` and `.env.*`);
   never commit it:

   ```bash
   cp .env.example .env
   ```

2. Fill in at least:

   - `NUXT_APP_SECRET` — at least 32 characters: `openssl rand -hex 32`. The container runs in
     production mode and **exits on startup** when the secret is missing or too short.
   - `POSTGRES_PASSWORD` — `korekto` is fine locally; use `openssl rand -hex 32` in production.
   - Review `APP_PORT` (the example ships `3000`, the same as the Compose default) and the
     `NUXT_PUBLIC_*` values.
   - Review `DB_PORT` — the local `db` container publishes `127.0.0.1:5432` by default; change
     it when another PostgreSQL already listens on the host.
   - `NUXT_OBJECT_STORAGE_*` — only required before using file-backed features
     ([Object storage](#5-object-storage)).

   `APP_IMAGE` is not needed for a local run because the image is built from the `Dockerfile`.
   The production stack requires it ([Deployment](#10-deployment)).

3. Build and start the stack:

   ```bash
   docker compose up --build
   ```

   This builds the app image (multi-stage `node:22-alpine`), starts `postgres:18-alpine`, waits
   for the database health check, applies pending migrations on app startup, and serves the app
   on `127.0.0.1:${APP_PORT}`.

   Container names and the `db-data` volume are scoped to the Compose project name (`korekto`).
   On a host that already runs another Korekto stack or checkout, give this installation its
   own project so they stay apart: `docker compose -p korekto-local up --build`.

4. Verify readiness. `.env` feeds Compose, not your shell — if you set a custom `APP_PORT`,
   export it first; the fallback below mirrors the Compose default:

   ```bash
   curl -fsS "http://localhost:${APP_PORT:-3000}/api/health"
   # {"status":"ok","database":"ok"}
   ```

5. Create the first user at `http://localhost:${APP_PORT:-3000}/register`
   ([Authentication and initial user setup](#6-authentication-and-initial-user-setup)).

Stop the stack with `docker compose down`; add `-v` to also delete the local database volume.
Tail logs with `docker compose logs -f app db`.

The production override `compose.prod.yaml` runs the prebuilt image from `APP_IMAGE`, makes the
app container read-only, and stops publishing the database port. This is what the deployment
pipeline uses ([Deployment](#10-deployment)).

### 2.2 Without Docker

1. `cp .env.example .env` and fill in the values ([Configuration](#3-configuration)).
2. Install dependencies:

   ```bash
   npm ci
   ```

3. Provision PostgreSQL 18:

   - Local container: `docker compose up -d db`. It publishes `127.0.0.1:${DB_PORT}` (default
     `5432`). If the port is taken, set `DB_PORT` and use the same port in `NUXT_DATABASE_URL`.
   - Or a managed PostgreSQL 18 instance; point `NUXT_DATABASE_URL` at it.

4. Development server (applies pending migrations on startup):

   ```bash
   npm run dev    # http://localhost:3000
   ```

   `npm run dev` reads `.env`. In development a missing `NUXT_DATABASE_URL` only logs a warning
   and skips migrations.

5. Production-style run without Docker:

   ```bash
   npm run build
   NODE_ENV=production HOST=0.0.0.0 PORT=3000 NITRO_HOST=0.0.0.0 NITRO_PORT=3000 \
     node .output/server/index.mjs
   ```

   Unlike the dev server, the built server reads its `NUXT_*` configuration from the **process
   environment**, not from a `.env` file on disk — export the variables or wrap the command.
   Requirements: `NUXT_DATABASE_URL` (migrations run on startup; a failure exits with code 1) and
   `NUXT_APP_SECRET` of at least 32 characters. Keep `server/db/migrations/` and
   `server/utils/ocr/tessdata/` relative to the working directory, exactly as the `Dockerfile`
   does. `npm run build` additionally runs `scripts/prepare-ocr-bundle.ts` (postbuild), which
   copies the tesseract.js-core WASM binaries that Nitro's tracer cannot see into
   `.output/server/node_modules` and fails the build when any OCR runtime file is missing;
   running from the repository root lets the built server find the bundled traineddata through
   its working-directory fallback.

6. Database tooling (`drizzle.config.ts` reads `NUXT_DATABASE_URL`, loading `.env` itself):
   `npm run db:generate`, `npm run db:migrate`, `npm run db:studio`.

## 3. Configuration

### 3.1 Where configuration lives

| Location                                   | Used for                                                                                                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env` (untracked)                         | Local development and the local Docker Compose stack. `.env.example` is the annotated template.                                                                               |
| `compose.yaml`                             | Interpolates shell/`.env` variables into the containers and builds the database URL from the `POSTGRES_*` values.                                                             |
| GitHub secrets `ENV_FILE` / `DEV_ENV_FILE` | The complete multiline contents of the production / development stack `.env`. Every deployment writes them to `/opt/korekto/.env` or `/opt/korekto-dev/.env` with mode `600`. |

Rules:

- Secrets never go in Git. `.gitignore` excludes `.env` and `.env.*` and keeps `.env.example`.
- Inside the app container, the `environment:` entries of `compose.yaml` take precedence over the
  `.env` file loaded through `env_file`.
- `NUXT_DATABASE_URL` is always built by Compose as
  `postgres://$POSTGRES_USER:$POSTGRES_PASSWORD@db:5432/$POSTGRES_DB`; you do not set it inside a
  stack.
- New environment variables must be added to `.env.example`, `runtimeConfig` in `nuxt.config.ts`,
  and the relevant doc (AGENTS.md rule).

### 3.2 Environment variables

| Variable                                | Required                                          | Default                         | Purpose                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_IMAGE`                             | Production/dev stacks                             | —                               | Image the stack runs, e.g. `ghcr.io/plutolabsapps/korekto:latest`. The pipeline overwrites it with the full commit SHA on every deploy; `compose.prod.yaml` refuses to start without it. |
| `APP_PORT`                              | No                                                | `3000`                          | Host port the app publishes on (`127.0.0.1:$APP_PORT:3000`). The development workflow forces `3011`.                                                                                     |
| `NUXT_PUBLIC_SITE_NAME`                 | No                                                | `Korekto`                       | Public site name (`runtimeConfig.public.siteName`).                                                                                                                                      |
| `NUXT_PUBLIC_SITE_URL`                  | No                                                | `http://localhost:3000`         | Public site URL, e.g. `https://korekto.plutolabs.app`.                                                                                                                                   |
| `NUXT_LOG_LEVEL`                        | No                                                | `info`                          | Logging level: `silent`, `error`, `warn`, `info`, `debug`, `trace` ([Logs](#11-logs)).                                                                                                   |
| `NUXT_APP_SECRET`                       | Yes in production (dev generates a temporary one) | —                               | At least 32 characters (`openssl rand -hex 32`). Encrypts the session cookie; the app exits on startup when shorter. Rotating it logs every user out.                                    |
| `POSTGRES_USER`                         | No                                                | `korekto`                       | Database user for the `db` container and the connection URL.                                                                                                                             |
| `POSTGRES_PASSWORD`                     | Yes in production                                 | `korekto`                       | Database password. Postgres applies it only when it creates an empty data volume; changing it later does not change the existing password.                                               |
| `POSTGRES_DB`                           | No                                                | `korekto`                       | Database name.                                                                                                                                                                           |
| `DB_PORT`                               | No                                                | `5432`                          | Host port of the local `db` container. Local development only; the production database publishes no ports.                                                                               |
| `NUXT_DATABASE_URL`                     | Yes outside Compose                               | —                               | Full PostgreSQL URL used by `npm run dev`, the bare `node .output/server/index.mjs` run, and drizzle-kit.                                                                                |
| `NUXT_OBJECT_STORAGE_ENDPOINT`          | For file features                                 | —                               | HTTPS endpoint of the bucket location, e.g. `https://fsn1.your-objectstorage.com`.                                                                                                       |
| `NUXT_OBJECT_STORAGE_REGION`            | For file features                                 | —                               | Bucket location identifier, e.g. `fsn1`.                                                                                                                                                 |
| `NUXT_OBJECT_STORAGE_BUCKET`            | For file features                                 | —                               | Globally unique private bucket name.                                                                                                                                                     |
| `NUXT_OBJECT_STORAGE_ACCESS_KEY_ID`     | For file features                                 | —                               | S3 access key generated in the Hetzner Console.                                                                                                                                          |
| `NUXT_OBJECT_STORAGE_SECRET_ACCESS_KEY` | For file features                                 | —                               | Matching S3 secret key (shown once at generation time).                                                                                                                                  |
| `NUXT_AI_PROVIDER`                      | No                                                | `mock` when unset               | AI provider (`mock`, `google`, `openai-compatible`); empty falls back to `NUXT_AI_PROTOCOL` and then `mock`.                                                                             |
| `NUXT_AI_PROTOCOL`                      | No                                                | —                               | Protocol hint used when `NUXT_AI_PROVIDER` is empty: `OpenAI` → `openai-compatible`, `Google` → `google`, `mock` (case-insensitive).                                                     |
| `NUXT_AI_MODEL`                         | No                                                | `gemini-2.5-flash` for `google` | Model identifier passed to the provider; required for `openai-compatible` and optional for `google`.                                                                                     |
| `NUXT_AI_API_KEY`                       | For `google` and `openai-compatible`              | —                               | API key (sent as `x-goog-api-key` for `google`, Bearer token for `openai-compatible`); a missing key fails the grading run with `errors.aiConfig`.                                       |
| `NUXT_AI_OPENAI_BASE_URL`               | No                                                | `https://api.openai.com/v1`     | Base URL for `openai-compatible` chat completions (`/chat/completions` is appended).                                                                                                     |
| `NUXT_AI_PROVIDER_URL`                  | No                                                | `https://api.openai.com/v1`     | Alias for `NUXT_AI_OPENAI_BASE_URL` used when `NUXT_AI_OPENAI_BASE_URL` is empty.                                                                                                        |
| `NUXT_AI_CONTEXT_WINDOW`                | No                                                | `32768`                         | Model context window in tokens; sizes completion `max_tokens` so reasoning and grading output fit.                                                                                       |
| `NUXT_OCR_LANGUAGES`                    | No                                                | `ces+eng`                       | Tesseract language list for OCR (`runtimeConfig.ocr.languages`); must match the traineddata bundled in `server/utils/ocr/tessdata`.                                                      |
| `NUXT_OCR_LANG_PATH`                    | No                                                | —                               | Optional folder with `.traineddata.gz` files (`runtimeConfig.ocr.langPath`); unset uses the lang data bundled in the repository and image.                                               |

Notes:

- The five `NUXT_OBJECT_STORAGE_*` values map to private `runtimeConfig.objectStorage` fields.
  Configuration is loaded lazily: the app (including `/api/health`) starts without them, and the
  first storage use fails with a configuration error.
- `NUXT_AI_PROVIDER` / `NUXT_AI_PROTOCOL` / `NUXT_AI_MODEL` / `NUXT_AI_API_KEY` /
  `NUXT_AI_OPENAI_BASE_URL` / `NUXT_AI_PROVIDER_URL` / `NUXT_AI_CONTEXT_WINDOW` map to
  `runtimeConfig.ai`. The `mock`, `google` and multimodal `openai-compatible` adapters under
  `server/utils/ai/` are implemented; unknown providers and missing credentials surface as a
  failed `ai_grading_runs` row with `errors.aiConfig`, never as a crashed request (see
  [architecture.md](architecture.md), section 4). The `openai-compatible` adapter grades page
  images directly and rasterizes PDF pages with `pdftoppm` (`poppler-utils` in the Docker image),
  so local or container runs outside the bundled Docker image need `poppler-utils` installed
  when PDF submissions are graded without OCR text.
- `NUXT_OCR_LANGUAGES` / `NUXT_OCR_LANG_PATH` map to `runtimeConfig.ocr` ([OCR](#8-ocr)). The
  defaults match the language data committed in the repository, so OCR needs no configuration.
- In production, `ENV_FILE` must contain `POSTGRES_PASSWORD` and a `NUXT_APP_SECRET` of at least
  32 characters; the deployment stops before building otherwise.

### 3.3 Production `.env` example

Safe placeholders only; put the real values into the `ENV_FILE` secret, never into Git:

```dotenv
APP_IMAGE=ghcr.io/plutolabsapps/korekto:latest
APP_PORT=3000

NUXT_PUBLIC_SITE_NAME=Korekto
NUXT_PUBLIC_SITE_URL=https://korekto.plutolabs.app
NUXT_LOG_LEVEL=info
NUXT_APP_SECRET=replace-with-openssl-rand-hex-32

POSTGRES_PASSWORD=replace-with-openssl-rand-hex-32

NUXT_OBJECT_STORAGE_ENDPOINT=https://fsn1.your-objectstorage.com
NUXT_OBJECT_STORAGE_REGION=fsn1
NUXT_OBJECT_STORAGE_BUCKET=replace-with-your-bucket-name
NUXT_OBJECT_STORAGE_ACCESS_KEY_ID=replace-with-your-access-key
NUXT_OBJECT_STORAGE_SECRET_ACCESS_KEY=replace-with-your-secret-key

NUXT_AI_PROVIDER=google
NUXT_AI_MODEL=gemini-2.5-flash
NUXT_AI_API_KEY=replace-with-your-gemini-key

# OCR (optional; defaults to ces+eng with lang data bundled in the repository)
NUXT_OCR_LANGUAGES=ces+eng
NUXT_OCR_LANG_PATH=
```

`POSTGRES_USER` and `POSTGRES_DB` default to `korekto`, so they are omitted. The deployment
replaces `APP_IMAGE` with the full commit SHA on every release. The complete production setup,
including the development stack's `DEV_ENV_FILE`, is described in
[deployment.md](deployment.md) steps 2–3.

## 4. Database

PostgreSQL 18 runs as the `db` service in `compose.yaml`. Data lives in the `db-data` Docker
volume (`korekto_db-data` in production, `korekto-dev_db-data` in the development stack) and
survives redeployments.

### Migrations

- Generated SQL migrations live in `server/db/migrations/` and are copied into the production
  image by the `Dockerfile`.
- On startup, `server/plugins/database.ts` calls `startMigrations()`
  (`server/utils/migrations.ts`), which applies all pending migrations before the app serves
  requests.
- In production a migration failure logs `Migrations failed` and exits with code 1, so the
  container health check fails and the deployment stops. In development the error is only logged,
  and a missing `NUXT_DATABASE_URL` skips migrations with a warning.

### Tooling

```bash
npm run db:generate   # create a migration from server/db/schema.ts (drizzle-kit)
npm run db:migrate    # apply pending migrations manually
npm run db:studio     # browser UI at https://local.drizzle.studio
npm run db:check      # CI guard: reject unapproved destructive migrations
```

`drizzle.config.ts` reads `NUXT_DATABASE_URL` (loading `.env` when present).

### Destructive-migration guard

`npm run db:check` (`scripts/check-migrations.ts`) fails when a migration contains
`DROP TABLE`, `DROP COLUMN`, `DROP SCHEMA`, `DROP TYPE`, `DROP VIEW`, `RENAME COLUMN`,
`RENAME TO`, `TRUNCATE`, `DELETE FROM`, or `SET DATA TYPE`, unless the file starts with:

```sql
-- allow-destructive: <reason>
```

Take a backup before deploying an approved destructive migration. Prefer additive changes
(new tables, new nullable or defaulted columns): they keep older releases compatible for
[rollback](#106-rollback).

### Backup and restoration

```bash
cd /opt/korekto
docker compose -f compose.yaml -f compose.prod.yaml exec -T db pg_dump -U korekto -d korekto > korekto.sql
```

Restore into an **empty** database: the dump contains `CREATE TABLE` and `CREATE TYPE`
statements, so restoring over a populated database fails with `already exists` errors that
plain `psql` does not stop on. `ON_ERROR_STOP=1` makes a failed restore fail loudly:

```bash
docker compose -f compose.yaml -f compose.prod.yaml exec -T db psql -U korekto -d postgres -c 'CREATE DATABASE korekto_restore'
docker compose -f compose.yaml -f compose.prod.yaml exec -T db psql -U korekto -d korekto_restore -v ON_ERROR_STOP=1 < korekto.sql
```

To serve the app from the restored copy, set `POSTGRES_DB=korekto_restore` in the stack's
`.env` and restart it — Compose rebuilds `NUXT_DATABASE_URL` from that value. Do not copy the
volume directory while Postgres is running. Schema-change workflow, query examples, and the
password-rotation caveat are documented in [database.md](database.md).

## 5. Object storage

Every application file (images, scans, PDFs, submissions, attachments, exports) is stored in a
private Hetzner Object Storage bucket through `useObjectStorage()`
(`server/utils/object-storage.ts`) — never on container or local disk.

1. Create a **private** bucket in the Hetzner Console (student submissions must never be public)
   and generate S3 credentials. Hetzner shows the secret key only once.
2. Set the five `NUXT_OBJECT_STORAGE_*` variables (table in [3.2](#32-environment-variables)):
   the endpoint and region depend on the bucket location (`https://fsn1.your-objectstorage.com`
   and `fsn1` for Falkenstein). Do not put the bucket name in the endpoint.
3. Restart the app after changing them. Configuration is lazy: startup succeeds without
   credentials, and the first storage use fails while they are missing or invalid.

Use separate buckets and credentials per environment and rotate credentials without printing or
logging their values. The storage interface (signed upload/download URLs, key rules) and the
security rules for contributors are documented in
[object-storage.md](object-storage.md).

## 6. Authentication and initial user setup

Email and password authentication with two roles, `teacher` and `student`, built on
nuxt-auth-utils.

### Create the first users

Use the registration UI at `/register`, or call the endpoint directly:

```bash
curl -fsS -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ada Teacher","email":"ada@example.com","password":"change-me-123","role":"teacher"}'
```

The response is `201` with the public user and a session cookie. Validation limits
(`shared/utils/auth.ts`): name 1–100 characters, email at most 254, password 8–128, role
`teacher` or `student`. A duplicate email returns `409` (`errors.emailTaken`). Login is the UI at
`/login` or `POST /api/auth/login`; logout is `DELETE /api/_auth/session` and clears the cookie
in that browser only.

### Session cookie

- Name `nuxt-auth-session`; `HttpOnly`, `Secure`, `SameSite=Lax`; lifetime 30 days
  (`session.maxAge` in `nuxt.config.ts`). There is no server-side session table.
- The payload is encrypted with a key derived from `NUXT_APP_SECRET`.
- The cookie is `Secure`, so over plain HTTP browsers keep it only on `localhost`. Logging in
  from another device via `http://<server-ip>` does not work; use `localhost` (SSH tunnel) or
  HTTPS.
- Every request re-validates the session against the database: a deleted user or a changed
  `session_version` gets `401` and the cookie is cleared. A server middleware rejects
  state-changing cross-site requests (`403`).

### Log everybody out

Increment the stored session versions; every existing session is rejected on its next request:

```sql
UPDATE users SET session_version = session_version + 1;
```

Or rotate `NUXT_APP_SECRET` ([3.2](#32-environment-variables)), which invalidates all cookies at
once — at the cost of every user logging in again.

Internals, page middleware, and error-translation helpers are documented in
[auth.md](auth.md).

## 7. Health checks and readiness

- `GET /api/health` (`server/api/health.get.ts`) runs `select 1` through the connection pool
  (5 s connect timeout, max 10 connections). It answers `200` with
  `{"status":"ok","database":"ok"}`, or `503` with `{"status":"error","database":"unavailable"}`
  when the database is unreachable.
- The `Dockerfile` adds a container `HEALTHCHECK`: `wget http://127.0.0.1:3000/api/health` every
  30 s, 3 s timeout, 10 s start period, 3 retries.
- The `db` container has a `pg_isready` health check (5 s interval), and the app container starts
  only when `db` is healthy (`depends_on: service_healthy`).
- Deployments poll `http://127.0.0.1:${APP_PORT}/api/health` for up to 150 s
  (30 attempts × 5 s) and require `"status":"ok"`. On timeout the run prints the last 100 lines
  of the `app` and `db` logs and fails.

## 8. OCR

Text extraction for submission images runs server-side with tesseract.js (`server/utils/ocr/`)
behind a deterministic `OcrEngine` seam. Teachers trigger a run from the submission panel (the
"Extract text" button opens the extraction dialog); the endpoints are
`GET /api/submissions/:submissionId/ocr` (persisted results) and `POST` on the same path (run).
Both are teacher-only and restricted to the assignment owner; `POST` accepts an optional
`{"fileIds": […]}` filter. A run downloads every confirmed image file of the submission,
preprocesses it in memory (EXIF orientation, alpha strip, grayscale, autocontrast, long-edge cap),
recognizes the text, stores the preprocessed PNG in Object Storage under the deterministic
`<originalKey>-ocr.png` key — the original object is never overwritten — and upserts one
`ocr_extractions` row per file; a re-run replaces the row in place. The AI grading pipeline reads
the newest extraction ([architecture.md](architecture.md), section 4); endpoint and schema details
live in [api-contracts.md](api-contracts.md) and [data-model.md](data-model.md).

Operational facts:

- **Offline by default.** The Tesseract traineddata for `ces+eng` is committed in the repository
  (`server/utils/ocr/tessdata/*.traineddata.gz`) and copied into the runtime image by the
  `Dockerfile`; tesseract.js falls back to its CDN only when the bundled folder is missing or
  `NUXT_OCR_LANG_PATH` overrides it ([3.2](#32-environment-variables)).
- **Cache.** tesseract.js writes gunzipped lang data under the system temp directory
  (`/tmp/korekto-ocr-cache`). The production app container has a read-only root filesystem with
  `/tmp` as tmpfs, so the cache is ephemeral: it is discarded with the container and never written
  to the image or the bucket.
- **Scope.** Confirmed image files only (JPEG, PNG, WebP). PDFs return
  `409 errors.ocrPdfUnsupported` until the multimodal grading path (#23) covers them.
- **Failure behavior.** Every failure is a typed error surfaced as a translated API error in the
  dialog — `409 errors.ocrNoFiles` (no confirmed images in scope), `409 errors.ocrPdfUnsupported`,
  `400 errors.ocrUnreadable` (stored object unreadable or corrupt), `400 errors.invalidInput`,
  `500 errors.ocrFailed` (engine failure) — and logged under the `ocr` tag; the app itself keeps
  running ([Logs](#11-logs)).
- **When a run fails**, check in order: the error message in the dialog; `ocr` log lines
  (`OCR extraction stored`, `OCR run finished`, `OCR engine failed` with the cause); that the image
  ships `server/utils/ocr/tessdata` (an image built without the `Dockerfile` COPY loses it); that
  `NUXT_OCR_LANGUAGES` matches the bundled data (another language needs its own traineddata); and
  Object Storage reachability for `errors.ocrUnreadable`
  ([Troubleshooting](#12-troubleshooting)).

## 9. Build and release pipeline

CI (`.github/workflows/ci.yml`) runs on pushes to `main` and `development` and on every pull
request, using Node.js 22:

1. `npm ci`
2. `npm run format:check` (Prettier)
3. `npm run lint` (ESLint)
4. `npm run db:check` (destructive-migration guard)
5. `npm run typecheck`
6. Migrate the CI database: `npx drizzle-kit migrate` against a `postgres:18-alpine` service
   container on `localhost:5432`
7. `npm run test` (Vitest)
8. `npm run build` (its postbuild step also prepares and asserts the OCR runtime bundle)
9. Vulnerability scanning: `npm audit --audit-level=critical` (hard gate), a full `npm audit --json` report and a CycloneDX SBOM generated from `package-lock.json`, uploaded as the `sbom-and-audit` artifact (30 days), then a tiered policy gate — critical and non-allowlisted high findings fail, moderate findings and the allowlisted `tar` high warn only. See [security-scanning.md](security-scanning.md).
10. Compose assertions: the production stack contains exactly the `app` and `db` services, the app
    publishes only container port 3000 on `127.0.0.1`, the production override adds no build
    section, and the database publishes no ports; the development stack is the isolated project
    `korekto-dev` publishing only `127.0.0.1:3011`.

A deployment starts only after CI for that branch succeeds (`workflow_run`).

### Images and releases

- The release job builds multi-arch images (`linux/amd64`, `linux/arm64`) and pushes them to GitHub
  Container Registry as `ghcr.io/plutolabsapps/korekto:<full-commit-sha>`, plus a floating tag:
  `latest` for production, `dev` for the development stack.
- The runtime image also bundles the committed OCR language data (`server/utils/ocr/tessdata`,
  copied by the `Dockerfile`), so OCR runs offline in every stack ([OCR](#8-ocr)).
- Every release therefore has an immutable full-SHA tag — this is the release identifier. Git
  semantic-version tags are cut manually at the release commit (the `package.json` version `0.1.0`
  maps to tag `v0.1.0`); the pipeline does not cut them automatically.

## 10. Deployment

Two stacks run on the same Hetzner server, driven by the same reusable workflow
`.github/workflows/deploy-stack.yml`:

| Stack       | Branch        | Directory          | Compose project | Compose files                                           | Port (loopback)               | Floating tag |
| ----------- | ------------- | ------------------ | --------------- | ------------------------------------------------------- | ----------------------------- | ------------ |
| Production  | `main`        | `/opt/korekto`     | `korekto`       | `compose.yaml`, `compose.prod.yaml`                     | `127.0.0.1:3000` (`APP_PORT`) | `latest`     |
| Development | `development` | `/opt/korekto-dev` | `korekto-dev`   | `compose.yaml`, `compose.prod.yaml`, `compose.dev.yaml` | `127.0.0.1:3011` (forced)     | `dev`        |

### 10.1 Server preparation (once)

Follow [deployment.md](deployment.md) step 1: current Ubuntu LTS, Docker Engine + Compose plugin
≥ 2.24.4, `curl`, `tar`, a dedicated `korekto` user in the `docker` group, and `/opt/korekto`.
`/opt/korekto-dev` and its database volume are created by the first development deployment.

### 10.2 GitHub repository secrets

Settings → Secrets and variables → Actions. Both stacks share the `HETZNER_*` and `GHCR_*`
secrets; the environment files are the only difference:

| Secret                     | Value                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENV_FILE`                 | Complete multiline contents of the production `.env` ([3.3](#33-production-env-example))                                                                                              |
| `DEV_ENV_FILE`             | Complete multiline contents of the development stack's `.env`                                                                                                                         |
| `HETZNER_HOST`             | Server IP address or SSH hostname                                                                                                                                                     |
| `HETZNER_USERNAME`         | `korekto`                                                                                                                                                                             |
| `HETZNER_SSH_KEY`          | Private SSH key for `korekto`, including header and footer                                                                                                                            |
| `HETZNER_SSH_PORT`         | SSH port; optional, defaults to `22`                                                                                                                                                  |
| `HETZNER_HOST_FINGERPRINT` | SHA256 fingerprint of the server's Ed25519 host key                                                                                                                                   |
| `GHCR_USERNAME`            | GitHub user or organization used to read GHCR                                                                                                                                         |
| `GHCR_READ_TOKEN`          | Optional; token with `read:packages` for manual pulls between deployments. When unset, the workflow logs the server in with its own run token (`packages: write`, valid for the run). |

Without `DEV_ENV_FILE`, the **Deploy development** run fails before building. Fingerprint and
token details are in [deployment.md](deployment.md) step 2.

### 10.3 First production deployment

1. Merge or push the desired commit into `main` (after CI succeeded).
2. In **Actions**, wait for **CI** and then **Deploy** to finish. For a run outside the normal
   trigger use **Actions → Deploy → Run workflow**; the `production` GitHub environment can
   additionally require reviewers.
3. Verify on the server:

   ```bash
   curl -fsS http://127.0.0.1:3000/api/health
   ```

### 10.4 Development stack

Push to `development`, wait for **CI**, then **Deploy development** (or run the workflow
manually). The stack runs from `/opt/korekto-dev` on port `3011` and publishes `:<full-commit-sha>`
and `dev` tags. Build `DEV_ENV_FILE` with values that belong to this stack only — its own
`NUXT_APP_SECRET`, database password, and preferably its own bucket. `APP_IMAGE` and `APP_PORT`
are overwritten on every deploy. Verify with
`curl -fsS http://127.0.0.1:3011/api/health`.

Note: `workflow_run` triggers always execute the workflow files from the **default branch**, so
`deploy.yml`, `deploy-dev.yml`, and `deploy-stack.yml` must reach `main` before a push to
`development` deploys anything.

### 10.5 What a deployment does

`.github/workflows/deploy-stack.yml` runs three jobs:

1. **check-env** — `ENV_FILE` must contain `POSTGRES_PASSWORD` and a `NUXT_APP_SECRET` of at least
   32 characters; otherwise the deployment stops before building.
2. **build** — checks out the triggering commit, builds the multi-arch image, and pushes the
   full-SHA tag plus the floating tag.
3. **deploy** — gated by the stack's GitHub environment. It stages the environment file, release
   metadata, the Compose files, and `scripts/remote-deploy.sh`, connects over SSH
   (Ed25519-only, pinned host fingerprint), and runs the script, which:
   - extracts the Compose files into the stack's app directory and writes `.env` with mode `600`;
   - upserts `APP_IMAGE` (and `APP_PORT` for the development stack);
   - logs in to GHCR, runs `docker compose pull app` and `up -d --remove-orphans`;
   - polls `/api/health` for 150 s; on failure prints the last 100 lines of `app` and `db` logs
     and exits 1.

`scripts/remote-deploy.sh` is the current deployment mechanism — it is shipped and executed by
`deploy-stack.yml` on every release.

### 10.6 Rollback

Find the previous release's full commit SHA in Actions or GHCR, then on the server:

```bash
cd /opt/korekto
sed -i 's|^APP_IMAGE=.*$|APP_IMAGE=ghcr.io/plutolabsapps/korekto:PREVIOUS_FULL_COMMIT_SHA|' .env
docker compose -f compose.yaml -f compose.prod.yaml pull app
docker compose -f compose.yaml -f compose.prod.yaml up -d
curl -fsS "http://127.0.0.1:$(sed -n 's/^APP_PORT=//p' .env | tail -n 1)/api/health"
```

For the development stack, `cd /opt/korekto-dev` and add `-f compose.dev.yaml` to each Compose
command; the health check is on port `3011`. A later deployment replaces `APP_IMAGE` again.

**Caveat:** rolling back the image does not roll back database migrations. It is safe when the
migrations added since the previous release are additive. If a release dropped or renamed columns,
restore a backup taken before it instead ([database.md](database.md#production)).

### 10.7 Rotating secrets

- **Application values:** update `ENV_FILE` (or `DEV_ENV_FILE`); the next deployment replaces that
  stack's `.env` with mode `600`.
- **`NUXT_APP_SECRET`:** update and deploy. All existing sessions become invalid; every user logs
  in again.
- **`POSTGRES_PASSWORD`:** two-step — first `ALTER USER` inside the database, then update the
  secret and deploy (Postgres keeps the password it was created with).
- **`GHCR_READ_TOKEN` / `HETZNER_SSH_KEY` / `HETZNER_HOST_FINGERPRINT`:** replace, deploy,
  verify, then revoke the old credential. Verify a changed host fingerprint out of band.
  `GHCR_READ_TOKEN` is optional: with it unset, deployments authenticate the server pull with
  the workflow's own run token; set it only for manual pulls between deployments.

Full commands for each rotation are in [deployment.md](deployment.md) "Rotate secrets".

## 11. Logs

### Mechanism and levels

Server code logs through `useLogger(tag)` (`server/utils/logger.ts`), a single consola instance
with a per-subsystem tag, writing to **stdout only** — there are no log files. The level comes
from `NUXT_LOG_LEVEL` (`runtimeConfig.logLevel`): `silent`, `error`, `warn`, `info`, `debug`, or
`trace`; unknown or missing values fall back to `info`. Set `NUXT_LOG_LEVEL=debug` and restart for
more detail.

### Where logs go

| Situation                | How to read logs                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`            | The dev server's terminal.                                                                                                                     |
| Docker (local or server) | Docker collects container stdout: `docker compose logs -f app db` (on the server, add the stack's `-f` list and run from the stack directory). |
| Failed deployment        | The Actions run automatically prints the last 100 lines of `app` and `db` logs.                                                                |

On the server:

```bash
# production
cd /opt/korekto
docker compose -f compose.yaml -f compose.prod.yaml logs -f app db

# development stack
cd /opt/korekto-dev
docker compose -f compose.yaml -f compose.prod.yaml -f compose.dev.yaml logs -f app db
```

Do not print `.env` in shared terminals or logs.

### What is logged

Structured, ID-only events — never passwords, tokens, or personal data beyond IDs (AGENTS.md
rule). Examples from the current code:

- `auth`: `User registered` with `{ userId, role }`; `Failed login attempt`; the missing/short
  `NUXT_APP_SECRET` startup error.
- `database`: `Migrations are up to date (N ms).`; `Migrations failed:` with the error;
  `Database is unreachable:` with the error; Postgres notices at `debug` level.
- `ocr`: `OCR extraction stored` with `{ submissionId, fileId, confidence, characters }`;
  `OCR run finished` with `{ submissionId, teacherId, files }`; `OCR engine failed` with the cause.

## 12. Troubleshooting

| Symptom                                                                       | Diagnosis and recovery                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A deploy workflow never starts, no run, no error                              | GitHub only triggers workflows whose files exist on the **default branch** (`main`). Merge `deploy.yml` / `deploy-stack.yml` (and `deploy-dev.yml`) into `main`; check `gh workflow list`.                                                                                      |
| App exits on startup: `NUXT_APP_SECRET must be set to at least 32 characters` | Set `NUXT_APP_SECRET` (`openssl rand -hex 32`) in `.env` or `ENV_FILE` and restart/redeploy. Only the dev server is exempt.                                                                                                                                                     |
| `Migrations failed` in the logs, deployment fails                             | Database unreachable or credentials wrong. Check `docker compose ps` (`db` healthy) and that `NUXT_DATABASE_URL` / `POSTGRES_*` agree. The app exits with code 1 in production; health returns 503 until fixed.                                                                 |
| `/api/health` returns 503                                                     | The database is unreachable from the app container: `db` down, wrong password, or wrong network. Inspect `docker compose logs db`.                                                                                                                                              |
| `password authentication failed`                                              | The volume was created with a different password. Locally: `docker compose down -v` (deletes local data). Production: `ALTER USER` first, then update `ENV_FILE` and deploy.                                                                                                    |
| Port already in use                                                           | Identify the owner with `sudo ss -ltnp '( sport = :3000 )'` and `docker ps --filter publish=3000`. Change `APP_PORT` (app) or `DB_PORT` (local database).                                                                                                                       |
| Compose error `Set APP_IMAGE in .env` / `Set POSTGRES_PASSWORD in .env`       | The production override requires both values. Add them to `.env` (local) or the `ENV_FILE` secret.                                                                                                                                                                              |
| Image pull denied                                                             | Check GHCR package permissions, `GHCR_USERNAME`, and that `GHCR_READ_TOKEN` has the `read:packages` scope (an unset `GHCR_READ_TOKEN` falls back to the workflow's own run token).                                                                                              |
| Deploy health-check timeout                                                   | The run prints the last 100 lines of `app` and `db` logs. Look for migration errors; confirm `APP_PORT` in `.env` matches the port the script probes.                                                                                                                           |
| Login works over `http://<ip>` but the cookie is not kept                     | The session cookie is `Secure`; browsers keep it on `localhost` or HTTPS only. Use an SSH tunnel or HTTPS.                                                                                                                                                                      |
| First file operation fails with a storage error                               | One of the five `NUXT_OBJECT_STORAGE_*` variables is missing, blank, or invalid. Startup succeeds (lazy config); the error appears on first use.                                                                                                                                |
| OCR run fails in the submission dialog                                        | Read the error message (`errors.ocrNoFiles`, `errors.ocrPdfUnsupported`, `errors.ocrUnreadable`, `errors.invalidInput`, `errors.ocrFailed`), then check `ocr`-tagged log lines, the bundled `server/utils/ocr/tessdata` in the image, and `NUXT_OCR_LANGUAGES` ([OCR](#8-ocr)). |
| `npm run db:check` fails                                                      | A migration contains a destructive statement. Make it additive, or add `-- allow-destructive: <reason>` at the top of the file and take a backup before deploying.                                                                                                              |
| SSH fingerprint mismatch                                                      | The workflow pins the Ed25519 host key and refuses mismatches. Verify the host identity out of band, then update `HETZNER_HOST_FINGERPRINT`. Never bypass host verification.                                                                                                    |

## 13. Further reading

| Document                                     | Contents                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [architecture.md](architecture.md)           | System design, stack constraints, submission state machine, AI provider pipeline           |
| [data-model.md](data-model.md)               | PostgreSQL schema, constraints, ER diagram                                                 |
| [api-contracts.md](api-contracts.md)         | Endpoint specifications                                                                    |
| [auth.md](auth.md)                           | Authentication internals, sessions, CSRF, page middleware                                  |
| [database.md](database.md)                   | Schema changes, migration rules, configuration, logs, backups                              |
| [object-storage.md](object-storage.md)       | Bucket setup, storage interface, security and operational rules                            |
| [deployment.md](deployment.md)               | Full Hetzner deployment runbook: server setup, secrets, releases, logs, rollback, rotation |
| [e2e.md](e2e.md)                             | Playwright end-to-end tests against the dev server; not part of the PR gates               |
| [security-scanning.md](security-scanning.md) | Dependency vulnerability thresholds, SBOM, allowlist, and remediation response             |
