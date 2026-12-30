# Deploying Korekto to Hetzner

The deployment uses GitHub Actions, GitHub Container Registry (GHCR), OpenSSH, and Docker Compose. It manages the Korekto application container and its PostgreSQL database container. Public request handling is managed outside this repository.

Two stacks run on the same server: **production** from `main` on port `3000` and the **development** stack from `development` on port `3011`. Both are driven by the same jobs in `.github/workflows/deploy-stack.yml`; `deploy.yml` and `deploy-dev.yml` only pick the parameters for their branch.

## Architecture

- GitHub Actions runs formatting, linting, type checking, tests, a production build, and dependency vulnerability scanning (critical and non-allowlisted high findings fail; moderate and the allowlisted `tar` high warn only) plus SBOM generation on pushes to `main` and `development`, and on pull requests. See [security-scanning.md](security-scanning.md). A deploy starts only after CI for that branch succeeds.
- Before building, the deploy checks that the stack's environment secret contains `POSTGRES_PASSWORD` and a `NUXT_APP_SECRET` of at least 32 characters, and stops otherwise.
- The release job builds `linux/amd64` and `linux/arm64` images and pushes `ghcr.io/plutolabsapps/korekto:<full-commit-sha>`, plus the floating tag `latest` for production and `dev` for the development stack.
- Production keeps its configuration in `/opt/korekto/.env` and runs `compose.yaml` with `compose.prod.yaml`. The development stack uses `/opt/korekto-dev/.env`, `compose.yaml`, `compose.prod.yaml`, and `compose.dev.yaml`.
- Compose project names are separate: production is `korekto`, the development stack is `korekto-dev` (`name:` in `compose.dev.yaml`, also passed as `-p` by the workflow). Separate names keep containers, network, and the `korekto-dev_db-data` volume away from production; CI asserts this.
- The application container listens on `127.0.0.1:3000` by default. Set `APP_PORT` to change the host port; the development workflow forces `APP_PORT=3011` into that stack's `.env`.
- PostgreSQL runs in the `db` container with data in the `korekto_db-data` volume. It publishes no ports. See [the database guide](database.md).
- The app applies pending database migrations on startup and exits if they fail.
- The deployment checks `http://127.0.0.1:<APP_PORT>/api/health` and fails if it does not return `{ "status": "ok" }`. The endpoint returns 503 when the database is unreachable.

## 1. Prepare the server

Use a current Ubuntu LTS server on Hetzner. Install Docker Engine and the Compose plugin by following the [official Docker Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/). Use Docker Compose 2.24.4 or newer because the production override uses `!reset`. Also install `curl` and `tar`.

Create a deployment user and application directory:

```bash
sudo adduser korekto
sudo usermod -aG docker korekto
sudo install -d -o korekto -g korekto /opt/korekto
```

Membership in `docker` grants effective root access to the host. Use a dedicated user, protect its SSH key, and do not share it for general administration. Log in again as `korekto` and confirm `docker compose version` works without `sudo`.

Configure SSH key authentication for `korekto`. Disable password authentication after confirming that the key works.

## 2. Add GitHub repository secrets

Open **Settings → Secrets and variables → Actions → New repository secret**. Add these secrets:

| Secret                     | Value                                                             |
| -------------------------- | ----------------------------------------------------------------- |
| `ENV_FILE`                 | The complete multiline contents of the production `.env` file     |
| `DEV_ENV_FILE`             | The complete multiline contents of the development stack's `.env` |
| `HETZNER_HOST`             | Server IP address or SSH hostname                                 |
| `HETZNER_USERNAME`         | `korekto`                                                         |
| `HETZNER_SSH_KEY`          | Private SSH key for `korekto`, including its header and footer    |
| `HETZNER_SSH_PORT`         | SSH port; optional, defaults to `22`                              |
| `HETZNER_HOST_FINGERPRINT` | SHA256 fingerprint of the server's Ed25519 host key               |
| `GHCR_USERNAME`            | GitHub user or organization used to read GHCR                     |
| `GHCR_READ_TOKEN`          | GitHub token with `read:packages` for the GHCR image              |

Both stacks SSH to the same server with the same `HETZNER_*` and `GHCR_*` secrets, so `DEV_ENV_FILE` is the only extra secret. Without it, the **Deploy development** run fails before building.

The workflow configures OpenSSH with `HostKeyAlgorithms=ssh-ed25519` and a pinned `known_hosts` entry. Through an already verified SSH session on the server, print the Ed25519 host public-key fingerprint:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | cut -d ' ' -f2
```

Copy the complete `SHA256:...` value into `HETZNER_HOST_FINGERPRINT`. You can independently confirm the same network key with `ssh-keyscan -t ed25519 -p 22 YOUR_SERVER_IP 2>/dev/null | ssh-keygen -lf -`. The workflow rejects a mismatched fingerprint and will not negotiate ECDSA or RSA host keys.

For a private GHCR package, use a classic personal access token with `read:packages`. Restrict its lifetime and rotate it regularly. GitHub's temporary workflow token publishes the image; the separate token only lets the server pull it.

## 3. Create the production environment

Start with `.env.example`, without committing the result:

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

# AI grading (#23): mock = deterministic provider without network,
# google = Gemini REST, openai-compatible = any chat-completions endpoint
NUXT_AI_PROVIDER=mock
NUXT_AI_PROTOCOL=
NUXT_AI_API_KEY=
NUXT_AI_MODEL=
NUXT_AI_OPENAI_BASE_URL=
NUXT_AI_PROVIDER_URL=
NUXT_AI_CONTEXT_WINDOW=

# OCR (optional; defaults to ces+eng with lang data bundled in the repository)
NUXT_OCR_LANGUAGES=ces+eng
NUXT_OCR_LANG_PATH=
```

`NUXT_APP_SECRET` signs session cookies; the app exits on startup if it is shorter than 32 characters. Changing it logs everyone out. `POSTGRES_PASSWORD` is required; Compose refuses to start without it. Generate it with `openssl rand -hex 32`. `POSTGRES_USER` and `POSTGRES_DB` default to `korekto`, and Compose builds the app's database URL from these values, so `NUXT_DATABASE_URL` and `DB_PORT` are not needed in production.

All five `NUXT_OBJECT_STORAGE_*` values are required before using file storage. See [the Object Storage guide](object-storage.md) for bucket setup, credential handling, and the complete environment contract. Add these private values to the same multiline `ENV_FILE` secret; never put real values in `.env.example` or Git. Each deployment replaces `APP_IMAGE` with the full commit SHA being released. Public Nuxt values and private Object Storage settings are read at runtime.

OCR ships its traineddata with the repository (`server/utils/ocr/tessdata`, copied into the runtime image), so extraction stays offline by default. `NUXT_OCR_LANGUAGES` switches the Tesseract language list (default `ces+eng`) and `NUXT_OCR_LANG_PATH` points at an alternate traineddata folder; without bundled data tesseract.js falls back to its jsDelivr CDN.

AI provider matrix (#23): `NUXT_AI_PROVIDER` selects `mock` (deterministic, no network), `google` (Gemini REST) or `openai-compatible` (any chat-completions endpoint). When `NUXT_AI_PROVIDER` is empty, `NUXT_AI_PROTOCOL` (`OpenAI` or `Google`, case-insensitive) selects `openai-compatible` or `google`, falling back to `mock`. `NUXT_AI_API_KEY` is required for `google` and `openai-compatible`; `NUXT_AI_MODEL` is required for `openai-compatible` and optional for `google` (falls back to `gemini-2.5-flash`); `NUXT_AI_OPENAI_BASE_URL` (or its alias `NUXT_AI_PROVIDER_URL`) overrides the endpoint for `openai-compatible` only (default `https://api.openai.com/v1`). `NUXT_AI_CONTEXT_WINDOW` sets the model context window in tokens (default `32768`) to size completion `max_tokens`. The `openai-compatible` provider grades images natively (`image_url` data URLs, EXIF-rotated and capped at 2500 px), rasterizes PDF pages to PNG via `pdftoppm` (bundled in the Docker image as `poppler-utils`) and supports criteria extraction from images using `json_schema` structured output (falling back to `json_object` on HTTP 400). Invalid or missing configuration never crashes boot: the first grading run fails with `errors.aiConfig` and a failed `ai_grading_runs` row carrying the same code. Deployed environments read these values from `ENV_FILE` (the `DEV_ENV_FILE` secret for development), so updating only local `.env` does not change the deployed stack's provider. The deploy workflow also upserts `NUXT_AI_PROVIDER`, `NUXT_AI_PROVIDER_URL`, `NUXT_AI_PROTOCOL`, `NUXT_AI_MODEL` and `NUXT_AI_CONTEXT_WINDOW` from repository GitHub Actions variables and `NUXT_AI_API_KEY` from the `NUXT_AI_API_KEY` secret into the stack `.env` whenever they are non-empty.

## 4. Run the first deployment

Push or merge the desired commit into `main`. In **Actions**, wait for **CI** and then **Deploy** to finish.

Verify on the server:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

Expected response:

```json
{ "status": "ok", "database": "ok" }
```

For an intentional release outside the normal CI trigger, use **Actions → Deploy → Run workflow** on `main`. The `production` GitHub environment can also be configured with required reviewers for an additional approval gate.

## 5. Deploy the development stack

The development stack is an ordinary staging copy of the same release pipeline: push to `development`, wait for **CI**, then **Deploy development**. The image is published as `:<full-commit-sha>` and `dev`, and the stack runs from `/opt/korekto-dev` as Compose project `korekto-dev` on `127.0.0.1:3011`. `/opt/korekto-dev` and its own empty database volume are created on the first run.

Build `DEV_ENV_FILE` from `.env.example` with values that belong to this stack only:

```dotenv
NUXT_PUBLIC_SITE_NAME=Korekto (dev)
NUXT_PUBLIC_SITE_URL=https://dev.korekto.plutolabs.app
NUXT_LOG_LEVEL=debug
NUXT_APP_SECRET=replace-with-own-openssl-rand-hex-32
POSTGRES_PASSWORD=replace-with-own-openssl-rand-hex-32
```

Never reuse production's `NUXT_APP_SECRET` (session cookies would be valid on both stacks) or production's database password, and consider a separate Object Storage bucket. `APP_IMAGE` and `APP_PORT` in `DEV_ENV_FILE` are overwritten on every deploy with the release SHA and `3011`.

Verify on the server:

```bash
curl -fsS http://127.0.0.1:3011/api/health
```

For a run outside the normal trigger, use **Actions → Deploy development → Run workflow**. Note that `workflow_run` triggers always execute the workflow files from the default branch, so `deploy-dev.yml` and `deploy-stack.yml` have to reach `main` before a push to `development` deploys anything.

## Updates, logs, and status

Normal updates require no server commands: merge to `main`, or push to `development`, and let CI/CD finish.

On the server, using the file set and project of the stack you want:

```bash
# production
cd /opt/korekto
docker compose -f compose.yaml -f compose.prod.yaml ps
docker compose -f compose.yaml -f compose.prod.yaml logs -f app db

# development stack
cd /opt/korekto-dev
docker compose -f compose.yaml -f compose.prod.yaml -f compose.dev.yaml ps
docker compose -f compose.yaml -f compose.prod.yaml -f compose.dev.yaml logs -f app db
```

The log level is set by `NUXT_LOG_LEVEL` in the stack's `ENV_FILE` secret. A failed deployment prints the last 100 lines of `app` and `db` logs in the Actions run.

Do not print `.env` in shared terminals or logs.

## Rollback

Every release has an immutable full-SHA image tag. Find the previous commit in GitHub Actions or GHCR, then select it on the server in the stack's own directory, keeping the `-f` list and project name that stack uses:

```bash
cd /opt/korekto
sed -i 's|^APP_IMAGE=.*$|APP_IMAGE=ghcr.io/plutolabsapps/korekto:PREVIOUS_FULL_COMMIT_SHA|' .env
docker compose -f compose.yaml -f compose.prod.yaml pull app
docker compose -f compose.yaml -f compose.prod.yaml up -d
curl -fsS "http://127.0.0.1:$(sed -n 's/^APP_PORT=//p' .env | tail -n 1)/api/health"
```

For the development stack, `cd /opt/korekto-dev` and add `-f compose.dev.yaml` to each Compose command; the health check is on port `3011`. A later deployment replaces `APP_IMAGE` again.

Rolling back the image does not roll back database migrations. It is safe when the migrations added since the previous release are additive. If a release dropped or renamed columns, restore a backup taken before it instead (see [the database guide](database.md#production)), and take a backup before deploying such changes.

## Rotate secrets

- **Application values:** update `ENV_FILE` (or `DEV_ENV_FILE` for the development stack); the next deployment replaces that stack's `.env` with mode `600`.
- **`NUXT_APP_SECRET`:** update it in `ENV_FILE` and deploy. All existing sessions become invalid and every user has to log in again.
- **Database password:** Postgres keeps the password it was created with, so changing `ENV_FILE` alone breaks the connection. First change it in the database, then update `POSTGRES_PASSWORD` in `ENV_FILE` and deploy:

  ```bash
  cd /opt/korekto
  docker compose -f compose.yaml -f compose.prod.yaml exec db psql -U korekto -d korekto -c "ALTER USER korekto PASSWORD 'NEW_PASSWORD';"
  ```

  The development stack has its own database: run the same command from `/opt/korekto-dev` with `-f compose.dev.yaml` added, and update `DEV_ENV_FILE`.

- **GHCR pull token:** create a replacement token, update `GHCR_READ_TOKEN`, deploy, verify the pull, then revoke the old token.
- **SSH key:** add the new public key to `korekto`'s `authorized_keys`, update `HETZNER_SSH_KEY`, run a manual deployment, then remove the old public key.
- **Host key changed:** verify the new fingerprint out of band before updating `HETZNER_HOST_FINGERPRINT`. Never bypass host verification to make a deployment pass.

## Troubleshooting

- **A deploy workflow never starts, with no run and no error:** GitHub only registers and triggers workflows whose file exists on the **default branch** (`main`), for both `workflow_run` and `workflow_dispatch`. A workflow that lives only on `development` is invisible to both triggers. `gh workflow list` or the Actions sidebar shows which workflows are registered; if yours is missing, merge its file into `main`.
- **Application port already in use:** identify the owner with `sudo ss -ltnp '( sport = :3000 )'` and `docker ps --filter publish=3000`. Stop or reconfigure only a service you have confirmed is no longer needed, or set a different `APP_PORT`.
- **Image pull denied:** check GHCR package permissions, `GHCR_USERNAME`, and the token's `read:packages` scope.
- **Health check timeout:** inspect `docker compose -f compose.yaml -f compose.prod.yaml logs app db`. `Migrations failed` or a 503 from `/api/health` points to the database. Confirm that `APP_PORT` in `.env` matches the port used by the health check.
- **SSH fingerprint mismatch:** investigate the host identity first; update the secret only after confirming an intentional host-key change.
