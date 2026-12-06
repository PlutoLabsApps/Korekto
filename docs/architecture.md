# Architecture

Korekto is a Nuxt 4 web application (and installable PWA) for AI-assisted grading of student work with mandatory teacher review before any result is visible to students.

Related documents:

- [Data model](data-model.md) — PostgreSQL + Drizzle ORM tables, constraints, and ER diagram
- [API contracts](api-contracts.md) — HTTP endpoints, validation schemas, authorization rules, and payloads
- [Authentication](auth.md) — cookie sessions, `requireUser` / `requireRole`, CSRF protection
- [Database](database.md) — PostgreSQL 18, Drizzle migrations, local and production setup
- [Object storage](object-storage.md) — Hetzner S3-compatible storage for all uploaded files
- [Deployment](deployment.md) — Docker Compose, GHCR, Hetzner release and rollback

## 1. System context and runtime topology

Production runs a two-container Docker Compose stack (`app` and `db`), enforced by CI in `.github/workflows/ci.yml`:

```mermaid
flowchart LR
  Client["Browser / PWA"] -->|HTTPS| Proxy["Reverse proxy (outside repo)"]
  Proxy -->|HTTP 127.0.0.1:3000| App["Nuxt 4 / Nitro app container"]
  App -->|SQL over internal network| DB[("PostgreSQL 18")]
  App -->|S3 API| S3[("Hetzner Object Storage")]
  Client -.->|Presigned PUT/GET| S3
  App -->|HTTPS anonymized payload| AI["AI / LLM provider"]
```

Key architectural constraints:

- **Two-container deployment (`app` + `db`):** CI rejects adding extra Compose services such as Redis. Asynchronous jobs (AI grading, notification delivery, retention cleanup) therefore use PostgreSQL-backed queues (`grading_jobs`, `notification_deliveries`) with `FOR UPDATE SKIP LOCKED`, executed by in-process Nitro workers inside `app`.
- **Stateless application container:** Local container disk is ephemeral. All uploaded images, scans, PDFs, and exports are stored in a private Hetzner Object Storage bucket via `useObjectStorage()` (`server/utils/object-storage.ts`).
- **Reverse proxy outside repo:** TLS termination and public ingress sit in front of `127.0.0.1:3000`. Client IP headers and rate limiting (`#52`) depend on that proxy configuration.

## 2. Application layering

| Layer        | Location        | Responsibility                                                                                |
| ------------ | --------------- | --------------------------------------------------------------------------------------------- |
| UI & PWA     | `app/`          | Vue 3 pages, Tailwind 4 UI components, Pinia state, `@nuxtjs/i18n` (`cs`, `en`), route guards |
| Shared       | `shared/utils/` | Single source of truth for limits, enums, state transitions, and Zod schemas (no DB/secrets)  |
| HTTP API     | `server/api/`   | Nitro handlers: auth (`requireUser`/`requireRole`), `readValidatedJson`, RBAC, DTO mapping    |
| Domain/Infra | `server/utils/` | DB pool, object storage, AI adapter, grading queue worker, audit logger, notifications        |
| Persistence  | `server/db/`    | Drizzle ORM schema (`schema.ts`) and forward-only SQL migrations (`migrations/`)              |

Dependency direction flows strictly downward: `app/` and `server/api/` both depend on `shared/utils/`; only `server/` accesses `server/db/`, `runtimeConfig` secrets, Object Storage, or external AI APIs.

## 3. Submission processing state machine

Submission status values and transition rules live in `shared/utils/submission-states.ts`. Invalid state transitions are rejected on the server with `409 Conflict` (`errors.invalidStateTransition`).

```mermaid
stateDiagram-v2
  [*] --> uploaded : Teacher uploads file(s)
  uploaded --> queued : Assigned to student & queued for AI
  uploaded --> needs_review : Assigned & teacher opens manual grading
  queued --> processing : Worker claims grading_job
  processing --> needs_review : AI draft / OCR saved
  processing --> failed : Permanent error or retries exhausted
  failed --> queued : Teacher retries AI grading
  failed --> needs_review : Teacher grades manually
  needs_review --> queued : Teacher requests AI re-run
  needs_review --> approved : Teacher approves evaluation
  needs_review --> rejected : Teacher rejects submission
  rejected --> queued : Teacher re-runs AI grading
  rejected --> needs_review : Teacher reopens for editing
  approved --> needs_review : Teacher edits evaluation before publish
  approved --> rejected : Teacher revokes approval
  approved --> published : Teacher publishes result to student
  published --> needs_review : Teacher reopens (e.g. accepted appeal)
```

### State definitions

| State          | Meaning                                                                                              | Student visibility |
| -------------- | ---------------------------------------------------------------------------------------------------- | ------------------ |
| `uploaded`     | File(s) stored in Object Storage (`T13`); may not yet be assigned to a student (`T14`, `T21`).       | Hidden             |
| `queued`       | Assigned to an assignment and student; waiting in `grading_jobs` (`T42`).                            | Hidden             |
| `processing`   | Worker holds an active lease; running preprocessing/OCR (`T22`) and AI evaluation (`T23`, `T24`).    | Hidden             |
| `failed`       | Automated processing failed (`T41`, `T42`). Any prior teacher evaluation remains intact.             | Hidden             |
| `needs_review` | Ready for mandatory teacher review (`T26`, `T27`). AI draft (if any) is visible only to the teacher. | Hidden             |
| `approved`     | Teacher explicitly reviewed and approved points, feedback, and recognized text (`T28`).              | Hidden             |
| `rejected`     | Teacher rejected the submission or evaluation (`T28`), e.g. illegible scan or wrong assignment.      | Hidden             |
| `published`    | Approved result released to the student (`T29`, `T30`); triggers notification (`T31`) and appeals.   | Visible (own only) |

### UI summary grouping

To keep teacher list views compact (matching the `T02` prototype), backend states map to three UI display groups via `toSubmissionDisplayGroup()` in `shared/utils/submission-states.ts`:

- `processing`: `uploaded`, `queued`, `processing`
- `needsReview`: `needs_review`, `failed`, `approved`, `rejected` (with detailed state badges shown in teacher views)
- `published`: `published`

### Related sub-workflows

- **Grading jobs (`grading_jobs.status`):** `pending` -> `running` -> `completed` | `failed` -> `dead_letter` (when `attempts >= max_attempts`). Retrying a `failed` or `dead_letter` job creates a new job row with a fresh `idempotency_key`.
- **Appeals (`appeals.status`):** `open` -> `under_review` -> `accepted` | `dismissed`. Accepting an appeal allows the teacher to reopen the submission (`published` -> `needs_review`), update points/feedback (`evaluation_history` logged), re-approve, and re-publish (`T32`, `T33`, `T50`).

## 4. AI provider selection and evaluation pipeline

### Selected provider and abstraction

Korekto interacts with external LLMs exclusively through a server-side `AiGradingProvider` interface under `server/utils/ai/`:

- **Primary provider (`google` / Google Gemini):** `gemini-2.5-flash` (default) with `gemini-2.5-pro` configurable via `NUXT_AI_MODEL`. Selected because it provides native multimodal vision over photos and multi-page PDFs (including handwritten math/text), enforces strict JSON Schema structured outputs, and reports exact token counts for cost tracking (`T43`).
- **Swappable adapters (`NUXT_AI_PROVIDER`):** The `AiGradingProvider` contract isolates prompt construction, schema validation, timeout handling (`AbortSignal.timeout`), and token/cost accounting from the rest of the application (`T23`). Alternative providers (e.g. `openai`) can be added without modifying endpoints or UI.
- **Deterministic `mock` provider (`NUXT_AI_PROVIDER=mock`):** Used in local development without external API keys, unit tests, and E2E CI workflows (`T15`, `T18`, `T39`).

### OCR and multimodal pipeline (`T22`, `T24`)

1. **Preprocessing & OCR extraction:** Validate file integrity/dimensions and extract recognized text (`OcrExtractor`), storing the text in `ai_grading_runs.recognized_text`. For handwritten/image submissions, the multimodal provider can perform OCR alongside criterion scoring or consume preprocessed image buffers.
2. **Structured rubric grading:** Send assignment instructions, structured criteria (`maxPoints` per criterion), and anonymized work content to `AiGradingProvider.grade()`. Validate the JSON response against a strict Zod schema (points bounded `0 <= points <= criterion.maxPoints`, per-criterion feedback, `uncertain` flag + reason, overall feedback).
3. **Immutable AI snapshots vs. teacher evaluation (`T25`, `T27`):**
   - Each run inserts an immutable `ai_grading_runs` row (`version = 1, 2, ...`) and `ai_criterion_suggestions` rows.
   - The teacher's working grade lives separately in `submission_evaluations` and `submission_criterion_evaluations`.
   - Re-running AI creates a new `ai_grading_runs` version and never overwrites teacher-edited evaluations; the teacher chooses whether to adopt the new draft.

### Reliability, quotas, and error handling (`T41`, `T42`, `T43`)

- **PostgreSQL queue:** A Nitro background worker polls `grading_jobs` (`next_run_at <= now()`) with `FOR UPDATE SKIP LOCKED` and sets `locked_at`. Stale locks (e.g., after container restart) expire after a lease window (e.g., 5 minutes) so interrupted jobs recover automatically.
- **Idempotency & deduplication:** Each queued job carries a deterministic `idempotency_key` for active runs, preventing duplicate concurrent grading jobs for the same submission (`T42`).
- **Transient vs. permanent failures:** Network timeouts, HTTP `429`, and `5xx` errors trigger exponential backoff up to `max_attempts`. Unreadable/corrupt files or repeated schema-validation failures are marked `failed` immediately with a safe i18n error key (`T41`).
- **Budgets & rate limits:** Before invoking the external API, the worker checks configured daily/monthly token or cost ceilings (`ai_usage_limits`) and records actual `prompt_tokens`, `completion_tokens`, and `estimated_cost_cents` on `ai_grading_runs` (`T43`).

## 5. File storage and retention (`T13`, `T21`, `T51`)

- **Private storage only:** All files live in Hetzner Object Storage via `useObjectStorage()` with server-generated UUID keys (`createObjectKey`). Never trust client paths or filenames as storage keys.
- **Validation:** Enforce MIME allow-list (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), magic-byte inspection on server, and per-file / per-batch byte limits defined in `shared/utils/submissions.ts`.
- **Upload paths:**
  - _Buffered upload_ (`multipart/form-data`) for bounded files and bulk upload batches (`T13`, `T21`).
  - _Presigned direct `PUT`_ (`getSignedUploadUrl`) + server confirmation endpoint for larger files (`docs/object-storage.md`), verifying object existence and size before marking the file ready.
- **Authorized reads:** Teachers and students never receive permanent bucket URLs. After checking object-level authorization, the API issues a short-lived signed `GET` URL (`15 min` default) or streams the object.
- **Retention & secure deletion (`T51`):** `submissions.retention_expires_at` governs automatic expiry. Deletion removes objects from Object Storage via `storage.remove(key)` before finalizing deletion metadata (`submission_files.deleted_at` or purge), ensuring failed S3 deletes are retried rather than leaving orphaned files.

## 6. Security, authorization, and privacy (`T17`, `T33`, `T34`, `T45`, `T52`)

- **Server-side RBAC (default deny):** Every API route validates session via `requireUser` / `requireRole` and checks resource ownership:
  - Teachers may only read/modify classes they own (`classes.teacher_id`), assignments in those classes, and submissions for those assignments.
  - Students may only read classes where they have an `active` `class_members` record, their own submissions (`submissions.student_id = user.id`), and evaluations **only when `submissions.status = 'published'`**. Draft AI suggestions (`ai_grading_runs`) and internal teacher rejection notes are never returned to students.
- **AI privacy boundary (`T17`):** Payloads sent to external AI providers must be strictly pseudonymous: include only opaque `runId`, assignment instructions, rubric criteria, and submission file/text. Never send student names, emails, user IDs, or class names.
- **Immutable audit trail (`T33`):** All evaluation edits, approvals, rejections, publications, and appeal resolutions append a record to `evaluation_history` (`actor_id`, `action`, `from_status`, `to_status`, `changes` JSONB, `created_at`). No API endpoint allows updating or deleting history rows.
- **GDPR export & deletion (`T45`):** Authenticated users can export their personal profile, memberships, submissions, published evaluations, and appeals. Account deletion anonymizes or cascades personal identifiers while preserving institutional integrity where required.

## 7. Notifications (`T31`, `T46`)

- **Outbox & deduplication:** Publishing a result (`T29`) or resolving an appeal (`T32`) inserts a `notifications` row with a unique `dedupe_key` (e.g. `result_published:<submissionId>:<publishedAtMs>` or `appeal_resolved:<appealId>`) and queues `notification_deliveries` per enabled channel (`in_app`, `email`).
- **User preferences (`T46`):** `notification_preferences` controls optional channels (e.g., email alerts) per event type. Delivery workers honor preferences and idempotency keys so retries never send duplicate messages.
