# Data Model

PostgreSQL 18 schema managed via Drizzle ORM (`server/db/schema.ts`) and forward-only SQL migrations (`server/db/migrations/`). See [the database guide](database.md) for Drizzle conventions (`casing: 'snake_case'`, additive migrations, `npm run db:check`).

> **Scope note:** `users` is already implemented (`0001_add_users.sql`). Remaining tables are added incrementally as their feature issues (`T08`–`T51`) are implemented.

## 1. Entity-relationship overview

```mermaid
erDiagram
  users ||--o{ classes : "owns (teacher_id)"
  users ||--o{ class_teachers : "teaches (teacher_id)"
  classes ||--o{ class_teachers : "has"
  users ||--o{ class_members : "joins (student_id)"
  classes ||--o{ class_members : "has"
  classes ||--o{ assignments : "has"
  assignments ||--o{ assignment_criteria : "has"
  assignments ||--o{ submissions : "receives"
  users ||--o{ submissions : "owns (student_id)"
  submissions ||--o{ submission_files : "contains"
  submissions ||--o{ grading_jobs : "queues"
  submissions ||--o{ ai_grading_runs : "generates"
  ai_grading_runs ||--o{ ai_criterion_suggestions : "proposes"
  assignment_criteria ||--o{ ai_criterion_suggestions : "scored_in"
  submissions ||--o| submission_evaluations : "has_active"
  submission_evaluations ||--o{ submission_criterion_evaluations : "scores"
  assignment_criteria ||--o{ submission_criterion_evaluations : "evaluated_by"
  submissions ||--o{ published_evaluations : "publishes"
  published_evaluations ||--o{ published_criterion_evaluations : "snapshots"
  assignment_criteria ||--o{ published_criterion_evaluations : "snapshotted_by"
  submissions ||--o{ evaluation_history : "audits"
  submissions ||--o{ appeals : "receives"
  users ||--o{ notifications : "receives"
  notifications ||--o{ notification_deliveries : "delivers"
  users ||--o| notification_preferences : "configures"
  ai_usage_limits
```

## 2. Enums and shared conventions

- **Primary keys:** `uuid` with `defaultRandom()`.
- **Timestamps:** `timestamp({ withTimezone: true })` in UTC (`created_at`, `updated_at`, lifecycle timestamps).
- **Points:** `numeric(6, 2)` mapped to JS `number` in Drizzle (supports whole and fractional points such as `2.5` without floating-point rounding errors).
- **PostgreSQL enums:**
  - `user_role`: `'teacher' | 'student'` _(existing)_
  - `class_member_status`: `'active' | 'removed'`
  - `submission_status`: `'uploaded' | 'queued' | 'processing' | 'failed' | 'needs_review' | 'approved' | 'rejected' | 'published'`
  - `grading_job_status`: `'pending' | 'running' | 'completed' | 'failed' | 'dead_letter'`
  - `submission_rejection_code`: `'file_quality' | 'wrong_assignment' | 'evaluation'`
  - `ai_grading_run_status`: `'succeeded' | 'failed'`
  - `appeal_status`: `'open' | 'under_review' | 'accepted' | 'dismissed'`
  - `notification_channel`: `'in_app' | 'email'`
  - `delivery_status`: `'pending' | 'running' | 'sent' | 'failed' | 'skipped'`

## 3. Tables

### 3.1 Identity and preferences (`T07`, `T08`, `T45`, `T46`)

#### `users` _(implemented in `0001_add_users.sql`)_

| Column            | Type           | Constraints / Default       | Notes                                 |
| ----------------- | -------------- | --------------------------- | ------------------------------------- |
| `id`              | `uuid`         | PK, `defaultRandom()`       |                                       |
| `email`           | `varchar(254)` | `NOT NULL`, `UNIQUE`        | Trimmed, lowercased                   |
| `password_hash`   | `text`         | `NOT NULL`                  | Scrypt hash; never returned to client |
| `name`            | `varchar(100)` | `NOT NULL`                  |                                       |
| `role`            | `user_role`    | `NOT NULL`                  | `'teacher'` or `'student'`            |
| `session_version` | `integer`      | `NOT NULL`, `DEFAULT 1`     | Incrementing revokes all sessions     |
| `created_at`      | `timestamptz`  | `NOT NULL`, `DEFAULT now()` |                                       |
| `updated_at`      | `timestamptz`  | `NOT NULL`, `DEFAULT now()` |                                       |

Planned additive columns (`T45` GDPR deletion):

- `deleted_at` (`timestamptz`, nullable) — soft-delete / anonymization timestamp when immediate cascade is blocked by institutional audit rules.

#### `notification_preferences` (`T46`)

| Column             | Type          | Constraints / Default                     | Notes                         |
| ------------------ | ------------- | ----------------------------------------- | ----------------------------- |
| `user_id`          | `uuid`        | PK, FK → `users.id` (`ON DELETE CASCADE`) | 1:1 with `users`              |
| `email_on_publish` | `boolean`     | `NOT NULL`, `DEFAULT true`                | Result published email        |
| `email_on_appeal`  | `boolean`     | `NOT NULL`, `DEFAULT true`                | Appeal filed / resolved email |
| `in_app_enabled`   | `boolean`     | `NOT NULL`, `DEFAULT true`                | In-app notification bell      |
| `updated_at`       | `timestamptz` | `NOT NULL`, `DEFAULT now()`               |                               |

### 3.2 Classes and membership (`T09`, `T10`, `T48`)

#### `classes`

| Column              | Type           | Constraints / Default                    | Notes                                    |
| ------------------- | -------------- | ---------------------------------------- | ---------------------------------------- |
| `id`                | `uuid`         | PK, `defaultRandom()`                    |                                          |
| `teacher_id`        | `uuid`         | `NOT NULL`, FK → `users.id` (`RESTRICT`) | Owning teacher                           |
| `name`              | `varchar(100)` | `NOT NULL`                               | e.g. `"4.B"`                             |
| `subject`           | `varchar(100)` | `NOT NULL`                               | e.g. `"Matematika"`                      |
| `school_year`       | `varchar(20)`  | nullable                                 | Optional academic term                   |
| `join_code`         | `varchar(16)`  | `NOT NULL`, `UNIQUE`                     | Case-insensitive / uppercase invite code |
| `join_code_enabled` | `boolean`      | `NOT NULL`, `DEFAULT true`               | Teacher can pause or regenerate code     |
| `archived_at`       | `timestamptz`  | nullable                                 | Read-only archive mode (`T48`)           |
| `created_at`        | `timestamptz`  | `NOT NULL`, `DEFAULT now()`              |                                          |
| `updated_at`        | `timestamptz`  | `NOT NULL`, `DEFAULT now()`              |                                          |

Indexes: `(teacher_id, archived_at)`. The owning teacher is also stored in `class_teachers`; only
this owner can delete the class, while all joined teachers share the other teaching workflows.

#### `class_teachers`

| Column       | Type          | Constraints / Default                     | Notes                             |
| ------------ | ------------- | ----------------------------------------- | --------------------------------- |
| `id`         | `uuid`        | PK, `defaultRandom()`                     |                                   |
| `class_id`   | `uuid`        | `NOT NULL`, FK → `classes.id` (`CASCADE`) |                                   |
| `teacher_id` | `uuid`        | `NOT NULL`, FK → `users.id` (`CASCADE`)   | Teacher joined through class code |
| `joined_at`  | `timestamptz` | `NOT NULL`, `DEFAULT now()`               |                                   |

Constraints & indexes: `UNIQUE (class_id, teacher_id)`, index on `(teacher_id)`. Existing owners
are backfilled into this table, and class creation inserts the owner in the same transaction.

#### `class_members`

| Column       | Type                  | Constraints / Default                     | Notes                        |
| ------------ | --------------------- | ----------------------------------------- | ---------------------------- |
| `id`         | `uuid`                | PK, `defaultRandom()`                     |                              |
| `class_id`   | `uuid`                | `NOT NULL`, FK → `classes.id` (`CASCADE`) |                              |
| `student_id` | `uuid`                | `NOT NULL`, FK → `users.id` (`CASCADE`)   |                              |
| `status`     | `class_member_status` | `NOT NULL`, `DEFAULT 'active'`            | `'active'` or `'removed'`    |
| `joined_at`  | `timestamptz`         | `NOT NULL`, `DEFAULT now()`               |                              |
| `removed_at` | `timestamptz`         | nullable                                  | Preserves historical linkage |

Constraints & indexes: partial unique index `UNIQUE (class_id, student_id) WHERE status = 'active'`, index on `(student_id, status)`. Leaving sets `status = 'removed'` and `removed_at`; rejoining inserts a new membership-period row, preserving every prior `joined_at` / `removed_at` interval.

### 3.3 Assignments and rubric criteria (`T11`, `T12`)

#### `assignments`

| Column          | Type           | Constraints / Default                     | Notes                                      |
| --------------- | -------------- | ----------------------------------------- | ------------------------------------------ |
| `id`            | `uuid`         | PK, `defaultRandom()`                     |                                            |
| `class_id`      | `uuid`         | `NOT NULL`, FK → `classes.id` (`CASCADE`) |                                            |
| `created_by_id` | `uuid`         | `NOT NULL`, FK → `users.id` (`RESTRICT`)  |                                            |
| `title`         | `varchar(200)` | `NOT NULL`                                |                                            |
| `description`   | `text`         | `NOT NULL`, `DEFAULT ''`                  | Visible assignment prompt / instructions   |
| `grading_notes` | `text`         | `NOT NULL`, `DEFAULT ''`                  | Teacher/AI grading guidance (teacher-only) |
| `due_at`        | `timestamptz`  | nullable                                  | Optional deadline                          |
| `max_points`    | `numeric(6,2)` | `NOT NULL`                                | `> 0`; matches sum of criteria when set    |
| `created_at`    | `timestamptz`  | `NOT NULL`, `DEFAULT now()`               |                                            |
| `updated_at`    | `timestamptz`  | `NOT NULL`, `DEFAULT now()`               |                                            |

Indexes: `(class_id, created_at)`.

#### `assignment_criteria`

| Column          | Type           | Constraints / Default                         | Notes                    |
| --------------- | -------------- | --------------------------------------------- | ------------------------ |
| `id`            | `uuid`         | PK, `defaultRandom()`                         |                          |
| `assignment_id` | `uuid`         | `NOT NULL`, FK → `assignments.id` (`CASCADE`) |                          |
| `name`          | `varchar(150)` | `NOT NULL`                                    | e.g. `"Úloha 1"`         |
| `description`   | `text`         | `NOT NULL`, `DEFAULT ''`                      | Rubric expectations      |
| `max_points`    | `numeric(6,2)` | `NOT NULL`                                    | `>= 0`                   |
| `position`      | `integer`      | `NOT NULL`                                    | Display/evaluation order |
| `created_at`    | `timestamptz`  | `NOT NULL`, `DEFAULT now()`                   |                          |

Constraints & indexes: `UNIQUE (assignment_id, position)`. Once any criterion is referenced by AI suggestions or teacher/published evaluations, the assignment's rubric is immutable: criterion content, order, and membership cannot be replaced. New grading semantics require a new assignment, preventing retained scores and snapshots from changing meaning.

### 3.4 Submissions and files (`T13`, `T14`, `T21`, `T51`)

#### `submissions`

| Column                 | Type                        | Constraints / Default                         | Notes                                                                      |
| ---------------------- | --------------------------- | --------------------------------------------- | -------------------------------------------------------------------------- |
| `id`                   | `uuid`                      | PK, `defaultRandom()`                         |                                                                            |
| `assignment_id`        | `uuid`                      | `NOT NULL`, FK → `assignments.id` (`CASCADE`) |                                                                            |
| `student_id`           | `uuid`                      | nullable, FK → `users.id` (`SET NULL`)        | Nullable before teacher assigns (`T14`, `T21`)                             |
| `uploaded_by_id`       | `uuid`                      | `NOT NULL`, FK → `users.id` (`RESTRICT`)      |                                                                            |
| `status`               | `submission_status`         | `NOT NULL`, `DEFAULT 'uploaded'`              | See [state machine](architecture.md#3-submission-processing-state-machine) |
| `rejection_code`       | `submission_rejection_code` | nullable                                      | Required when rejected; controls AI retry eligibility                      |
| `rejection_reason`     | `text`                      | nullable                                      | Teacher-only explanation                                                   |
| `approved_by_id`       | `uuid`                      | nullable, FK → `users.id` (`SET NULL`)        |                                                                            |
| `approved_at`          | `timestamptz`               | nullable                                      |                                                                            |
| `published_by_id`      | `uuid`                      | nullable, FK → `users.id` (`SET NULL`)        |                                                                            |
| `published_at`         | `timestamptz`               | nullable                                      | Latest publication timestamp                                               |
| `publication_version`  | `integer`                   | `NOT NULL`, `DEFAULT 0`                       | Incremented atomically on each publication                                 |
| `retention_expires_at` | `timestamptz`               | nullable                                      | Automated file purge deadline (`T51`)                                      |
| `deleted_at`           | `timestamptz`               | nullable                                      | Soft deletion retains audit history                                        |
| `created_at`           | `timestamptz`               | `NOT NULL`, `DEFAULT now()`                   |                                                                            |
| `updated_at`           | `timestamptz`               | `NOT NULL`, `DEFAULT now()`                   |                                                                            |

Indexes: `(assignment_id, status)`, `(student_id, status)`, `(retention_expires_at)`.
A partial unique index `UNIQUE (assignment_id, student_id) WHERE student_id IS NOT NULL AND deleted_at IS NULL` enforces one non-deleted submission per student per assignment. Re-submission replaces files on the existing submission through teacher review; it never creates a second active row. `status = 'approved'` is the only approval state—there is no parallel evaluation decision.

#### `submission_files`

| Column              | Type            | Constraints / Default                         | Notes                                                            |
| ------------------- | --------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| `id`                | `uuid`          | PK, `defaultRandom()`                         |                                                                  |
| `submission_id`     | `uuid`          | `NOT NULL`, FK → `submissions.id` (`CASCADE`) | Supports multi-page photos + PDFs                                |
| `object_key`        | `varchar(1024)` | `NOT NULL`, `UNIQUE`                          | Server-generated S3 key (`createObjectKey`)                      |
| `original_filename` | `varchar(255)`  | `NOT NULL`                                    | Display name only (never trusted as path)                        |
| `mime_type`         | `varchar(100)`  | `NOT NULL`                                    | Verified by server magic-byte check                              |
| `size_bytes`        | `integer`       | `NOT NULL`                                    | `> 0`                                                            |
| `sha256`            | `varchar(64)`   | nullable                                      | Set during confirmation; integrity & duplicate-upload detection  |
| `page_order`        | `integer`       | `NOT NULL`, `DEFAULT 1`                       | Ordering for multi-image submissions                             |
| `confirmed_at`      | `timestamptz`   | nullable                                      | `NULL` for pending direct uploads; set after server verification |
| `deleted_at`        | `timestamptz`   | nullable                                      | Set only after S3 `remove()` succeeds (`T51`)                    |
| `created_at`        | `timestamptz`   | `NOT NULL`, `DEFAULT now()`                   |                                                                  |

Indexes: `(submission_id, page_order)`. A check requires `sha256 IS NOT NULL` whenever `confirmed_at IS NOT NULL`.

#### `ocr_extractions`

| Column          | Type            | Constraints / Default                                        | Notes                                                                |
| --------------- | --------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| `id`            | `uuid`          | PK, `defaultRandom()`                                        |                                                                      |
| `submission_id` | `uuid`          | `NOT NULL`, FK → `submissions.id` (`CASCADE`)                |                                                                      |
| `file_id`       | `uuid`          | `NOT NULL`, FK → `submission_files.id` (`CASCADE`), `UNIQUE` | One authoritative row per file; OCR re-runs replace it in place      |
| `object_key`    | `varchar(1024)` | `NOT NULL`, `UNIQUE`                                         | Derived preprocessed PNG in Object Storage (`<originalKey>-ocr.png`) |
| `text`          | `text`          | `NOT NULL`                                                   | Recognized text (`T22`)                                              |
| `confidence`    | `numeric(5,2)`  | `NOT NULL`                                                   | Tesseract confidence, `0–100`                                        |
| `engine`        | `varchar(100)`  | `NOT NULL`                                                   | e.g. `'tesseract.js (ces+eng)'`                                      |
| `extracted_at`  | `timestamptz`   | `NOT NULL`, `DEFAULT now()`                                  |                                                                      |

Indexes: unique `(file_id)`, `(submission_id)`. The AI provider (#15) reads the newest extraction per submission to fill `ai_grading_runs.recognized_text` instead of synthesizing extraction; until `ai_grading_runs` exists, this table is the source of truth for OCR text.

### 3.5 Async grading queue and AI snapshots (`T22`–`T25`, `T41`–`T43`)

#### `grading_jobs`

| Column               | Type                 | Constraints / Default                         | Notes                                             |
| -------------------- | -------------------- | --------------------------------------------- | ------------------------------------------------- |
| `id`                 | `uuid`               | PK, `defaultRandom()`                         |                                                   |
| `submission_id`      | `uuid`               | `NOT NULL`, FK → `submissions.id` (`CASCADE`) |                                                   |
| `requested_by_id`    | `uuid`               | `NOT NULL`, FK → `users.id` (`RESTRICT`)      |                                                   |
| `status`             | `grading_job_status` | `NOT NULL`, `DEFAULT 'pending'`               |                                                   |
| `idempotency_key`    | `varchar(128)`       | `NOT NULL`, `UNIQUE`                          | Request-level deduplication (`T42`)               |
| `attempts`           | `integer`            | `NOT NULL`, `DEFAULT 0`                       |                                                   |
| `max_attempts`       | `integer`            | `NOT NULL`, `DEFAULT 3`                       |                                                   |
| `next_run_at`        | `timestamptz`        | `NOT NULL`, `DEFAULT now()`                   | Backoff scheduling                                |
| `lock_token`         | `uuid`               | nullable                                      | Random fencing token for the current worker lease |
| `locked_at`          | `timestamptz`        | nullable                                      | Lease timestamp for worker recovery               |
| `heartbeat_at`       | `timestamptz`        | nullable                                      | Renewed while the worker holds the lease          |
| `started_at`         | `timestamptz`        | nullable                                      |                                                   |
| `finished_at`        | `timestamptz`        | nullable                                      |                                                   |
| `last_error_code`    | `varchar(64)`        | nullable                                      | i18n error key (`errors.aiTimeout`, …)            |
| `last_error_message` | `text`               | nullable                                      | Sanitized diagnostic detail (no PII)              |
| `created_at`         | `timestamptz`        | `NOT NULL`, `DEFAULT now()`                   |                                                   |

Indexes: `(status, next_run_at)`, `(submission_id, created_at)`, and partial unique `UNIQUE (submission_id) WHERE status IN ('pending', 'running')`. Enqueue plus the submission transition is one transaction. Workers complete jobs and insert results only with a matching `id`, `status = 'running'`, and `lock_token`, preventing stale lease holders from writing.

#### `ai_grading_runs`

| Column                 | Type                    | Constraints / Default                         | Notes                                             |
| ---------------------- | ----------------------- | --------------------------------------------- | ------------------------------------------------- |
| `id`                   | `uuid`                  | PK, `defaultRandom()`                         |                                                   |
| `submission_id`        | `uuid`                  | `NOT NULL`, FK → `submissions.id` (`CASCADE`) |                                                   |
| `grading_job_id`       | `uuid`                  | nullable, FK → `grading_jobs.id` (`SET NULL`) |                                                   |
| `version`              | `integer`               | `NOT NULL`                                    | Monotonic per submission (`T25`)                  |
| `provider`             | `varchar(40)`           | `NOT NULL`                                    | e.g. `'google'`, `'mock'`                         |
| `model`                | `varchar(80)`           | `NOT NULL`                                    | e.g. `'gemini-2.5-flash'`                         |
| `status`               | `ai_grading_run_status` | `NOT NULL`                                    | `'succeeded'` or `'failed'`                       |
| `recognized_text`      | `text`                  | `NOT NULL`, `DEFAULT ''`                      | Extracted/OCR text (`T22`)                        |
| `overall_feedback`     | `text`                  | `NOT NULL`, `DEFAULT ''`                      |                                                   |
| `prompt_tokens`        | `integer`               | `NOT NULL`, `DEFAULT 0`                       | Token accounting (`T43`)                          |
| `completion_tokens`    | `integer`               | `NOT NULL`, `DEFAULT 0`                       | Token accounting (`T43`)                          |
| `estimated_cost_cents` | `integer`               | `NOT NULL`, `DEFAULT 0`                       | Cost tracking in 1/100 USD/EUR cent or millicents |
| `latency_ms`           | `integer`               | nullable                                      |                                                   |
| `error_code`           | `varchar(64)`           | nullable                                      | Set when `status = 'failed'`                      |
| `created_at`           | `timestamptz`           | `NOT NULL`, `DEFAULT now()`                   | Immutable snapshot                                |

Constraints & indexes: `UNIQUE (submission_id, version)`, `UNIQUE (grading_job_id)`, index on `(created_at)`. A run must belong to the same submission as its grading job, enforced by the fenced worker transaction.

> **Implementation note (#15, migration `0006_add_ai_grading`):** prototype grading runs synchronously, so `grading_jobs` and the `grading_job_id` column are deferred to T42; the run table carries every other column above.

#### `ai_criterion_suggestions`

| Column               | Type           | Constraints / Default                                  | Notes                               |
| -------------------- | -------------- | ------------------------------------------------------ | ----------------------------------- |
| `id`                 | `uuid`         | PK, `defaultRandom()`                                  |                                     |
| `run_id`             | `uuid`         | `NOT NULL`, FK → `ai_grading_runs.id` (`CASCADE`)      |                                     |
| `criterion_id`       | `uuid`         | `NOT NULL`, FK → `assignment_criteria.id` (`RESTRICT`) |                                     |
| `suggested_points`   | `numeric(6,2)` | `NOT NULL`                                             | Bounded `[0, criterion.max_points]` |
| `feedback`           | `text`         | `NOT NULL`, `DEFAULT ''`                               |                                     |
| `uncertain`          | `boolean`      | `NOT NULL`, `DEFAULT false`                            | Marks low-confidence items          |
| `uncertainty_reason` | `text`         | nullable                                               |                                     |

Constraints: `UNIQUE (run_id, criterion_id)`.

### 3.6 Teacher-owned evaluations and audit history (`T27`–`T29`, `T33`)

#### `submission_evaluations`

| Column             | Type           | Constraints / Default                                   | Notes                                    |
| ------------------ | -------------- | ------------------------------------------------------- | ---------------------------------------- |
| `id`               | `uuid`         | PK, `defaultRandom()`                                   |                                          |
| `submission_id`    | `uuid`         | `NOT NULL`, `UNIQUE`, FK → `submissions.id` (`CASCADE`) | Active teacher-owned evaluation          |
| `source_ai_run_id` | `uuid`         | nullable, FK → `ai_grading_runs.id` (`SET NULL`)        | Last AI run applied as baseline          |
| `recognized_text`  | `text`         | `NOT NULL`, `DEFAULT ''`                                | Teacher-editable recognized text (`T27`) |
| `overall_feedback` | `text`         | `NOT NULL`, `DEFAULT ''`                                | Teacher-editable overall feedback        |
| `total_points`     | `numeric(6,2)` | `NOT NULL`, `DEFAULT 0`                                 | Sum of criterion points                  |
| `reviewed_by_id`   | `uuid`         | nullable, FK → `users.id` (`SET NULL`)                  |                                          |
| `reviewed_at`      | `timestamptz`  | nullable                                                |                                          |
| `created_at`       | `timestamptz`  | `NOT NULL`, `DEFAULT now()`                             |                                          |
| `updated_at`       | `timestamptz`  | `NOT NULL`, `DEFAULT now()`                             |                                          |

Applying an AI run validates in the same transaction that `source_ai_run_id` belongs to the evaluation's submission. Approval and rejection metadata live only on `submissions`, so the working evaluation cannot disagree with lifecycle state.

#### `submission_criterion_evaluations`

| Column               | Type           | Constraints / Default                                    | Notes                    |
| -------------------- | -------------- | -------------------------------------------------------- | ------------------------ |
| `id`                 | `uuid`         | PK, `defaultRandom()`                                    |                          |
| `evaluation_id`      | `uuid`         | `NOT NULL`, FK → `submission_evaluations.id` (`CASCADE`) |                          |
| `criterion_id`       | `uuid`         | `NOT NULL`, FK → `assignment_criteria.id` (`RESTRICT`)   |                          |
| `points`             | `numeric(6,2)` | `NOT NULL`                                               | Teacher-approved score   |
| `feedback`           | `text`         | `NOT NULL`, `DEFAULT ''`                                 |                          |
| `uncertain_resolved` | `boolean`      | `NOT NULL`, `DEFAULT true`                               | Tracks review of AI flag |

Constraints: `UNIQUE (evaluation_id, criterion_id)`. Evaluation writes transactionally require the submitted criterion ID set to equal the criteria belonging to the submission's assignment; the rubric immutability rule prevents that relationship from changing after grading data exists.

#### `published_evaluations` _(immutable student-visible snapshots)_

| Column                 | Type           | Constraints / Default                                       | Notes                                 |
| ---------------------- | -------------- | ----------------------------------------------------------- | ------------------------------------- |
| `id`                   | `uuid`         | PK, `defaultRandom()`                                       |                                       |
| `submission_id`        | `uuid`         | `NOT NULL`, FK → `submissions.id` (`CASCADE` only on purge) |                                       |
| `publication_version`  | `integer`      | `NOT NULL`                                                  | Matches the publication transaction   |
| `source_evaluation_id` | `uuid`         | `NOT NULL`, FK → `submission_evaluations.id` (`RESTRICT`)   | Working row copied into this snapshot |
| `recognized_text`      | `text`         | `NOT NULL`                                                  | Immutable published text              |
| `overall_feedback`     | `text`         | `NOT NULL`                                                  | Immutable published feedback          |
| `total_points`         | `numeric(6,2)` | `NOT NULL`                                                  | Immutable published score             |
| `published_by_id`      | `uuid`         | nullable, FK → `users.id` (`SET NULL`)                      |                                       |
| `published_at`         | `timestamptz`  | `NOT NULL`, `DEFAULT now()`                                 |                                       |

Constraints & indexes: `UNIQUE (submission_id, publication_version)`, index on `(submission_id, published_at DESC)`. Student reads use the latest snapshot regardless of the current working submission status.

#### `published_criterion_evaluations`

| Column                    | Type           | Constraints / Default                                            | Notes |
| ------------------------- | -------------- | ---------------------------------------------------------------- | ----- |
| `id`                      | `uuid`         | PK, `defaultRandom()`                                            |       |
| `published_evaluation_id` | `uuid`         | `NOT NULL`, FK → `published_evaluations.id` (`CASCADE` on purge) |       |
| `criterion_id`            | `uuid`         | `NOT NULL`, FK → `assignment_criteria.id` (`RESTRICT`)           |       |
| `points`                  | `numeric(6,2)` | `NOT NULL`                                                       |       |
| `feedback`                | `text`         | `NOT NULL`, `DEFAULT ''`                                         |       |

Constraints: `UNIQUE (published_evaluation_id, criterion_id)`. Publication copies all active criterion rows in the same compare-and-swap transaction that increments `publication_version` and emits notifications.

#### `evaluation_history` _(append-only audit log, `T33`)_

| Column          | Type                | Constraints / Default                          | Notes                                                                                             |
| --------------- | ------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `id`            | `uuid`              | PK, `defaultRandom()`                          |                                                                                                   |
| `submission_id` | `uuid`              | `NOT NULL`, FK → `submissions.id` (`RESTRICT`) | Retained by soft deletion; removable only by explicit GDPR/legal-retention purge                  |
| `actor_id`      | `uuid`              | nullable, FK → `users.id` (`SET NULL`)         | `NULL` for system/worker transitions                                                              |
| `action`        | `varchar(64)`       | `NOT NULL`                                     | e.g. `ai_draft_applied`, `teacher_edited`, `approved`, `rejected`, `published`, `appeal_resolved` |
| `from_status`   | `submission_status` | nullable                                       | Previous lifecycle status                                                                         |
| `to_status`     | `submission_status` | nullable                                       | Next lifecycle status                                                                             |
| `changes`       | `jsonb`             | `NOT NULL`, `DEFAULT '{}'`                     | Structured before/after diff of points/feedback/text                                              |
| `created_at`    | `timestamptz`       | `NOT NULL`, `DEFAULT now()`                    |                                                                                                   |

Indexes: `(submission_id, created_at)`.

### 3.7 Appeals, notifications, and AI quotas (`T31`, `T32`, `T43`, `T46`)

#### `appeals`

| Column             | Type            | Constraints / Default                         | Notes                                                   |
| ------------------ | --------------- | --------------------------------------------- | ------------------------------------------------------- |
| `id`               | `uuid`          | PK, `defaultRandom()`                         |                                                         |
| `submission_id`    | `uuid`          | `NOT NULL`, FK → `submissions.id` (`CASCADE`) |                                                         |
| `student_id`       | `uuid`          | `NOT NULL`, FK → `users.id` (`CASCADE`)       |                                                         |
| `status`           | `appeal_status` | `NOT NULL`, `DEFAULT 'open'`                  | `'open'`, `'under_review'`, `'accepted'`, `'dismissed'` |
| `reason`           | `text`          | `NOT NULL`                                    | Student justification                                   |
| `teacher_response` | `text`          | nullable                                      | Resolution note visible to student                      |
| `resolved_by_id`   | `uuid`          | nullable, FK → `users.id` (`SET NULL`)        |                                                         |
| `resolved_at`      | `timestamptz`   | nullable                                      |                                                         |
| `created_at`       | `timestamptz`   | `NOT NULL`, `DEFAULT now()`                   |                                                         |
| `updated_at`       | `timestamptz`   | `NOT NULL`, `DEFAULT now()`                   |                                                         |

Indexes: `(student_id, status)`.
Rule: `UNIQUE (submission_id)` permits one appeal per submission over its lifetime. Re-publication does not restore appeal eligibility. Accepting the appeal and reopening its submission occur in one transaction; dismissal does not change the submission or published snapshot.

#### `notifications`

| Column        | Type           | Constraints / Default                   | Notes                                           |
| ------------- | -------------- | --------------------------------------- | ----------------------------------------------- |
| `id`          | `uuid`         | PK, `defaultRandom()`                   |                                                 |
| `user_id`     | `uuid`         | `NOT NULL`, FK → `users.id` (`CASCADE`) | Recipient                                       |
| `type`        | `varchar(64)`  | `NOT NULL`                              | `'result_published'`, `'appeal_resolved'`, …    |
| `entity_type` | `varchar(40)`  | `NOT NULL`                              | `'submission'`, `'appeal'`                      |
| `entity_id`   | `uuid`         | `NOT NULL`                              | Target entity ID                                |
| `dedupe_key`  | `varchar(160)` | `NOT NULL`, `UNIQUE`                    | Prevents duplicate notifications (`T31`, `T46`) |
| `payload`     | `jsonb`        | `NOT NULL`, `DEFAULT '{}'`              | Metadata/i18n params (no secrets)               |
| `read_at`     | `timestamptz`  | nullable                                |                                                 |
| `created_at`  | `timestamptz`  | `NOT NULL`, `DEFAULT now()`             |                                                 |

Indexes: `(user_id, read_at, created_at)`.

#### `notification_deliveries`

| Column            | Type                   | Constraints / Default                           | Notes                   |
| ----------------- | ---------------------- | ----------------------------------------------- | ----------------------- |
| `id`              | `uuid`                 | PK, `defaultRandom()`                           |                         |
| `notification_id` | `uuid`                 | `NOT NULL`, FK → `notifications.id` (`CASCADE`) |                         |
| `channel`         | `notification_channel` | `NOT NULL`                                      | `'in_app'` or `'email'` |
| `status`          | `delivery_status`      | `NOT NULL`, `DEFAULT 'pending'`                 |                         |
| `attempts`        | `integer`              | `NOT NULL`, `DEFAULT 0`                         |                         |
| `next_run_at`     | `timestamptz`          | `NOT NULL`, `DEFAULT now()`                     |                         |
| `lock_token`      | `uuid`                 | nullable                                        | Worker fencing token    |
| `locked_at`       | `timestamptz`          | nullable                                        | Lease start             |
| `heartbeat_at`    | `timestamptz`          | nullable                                        | Lease renewal           |
| `last_error`      | `text`                 | nullable                                        |                         |
| `sent_at`         | `timestamptz`          | nullable                                        |                         |
| `created_at`      | `timestamptz`          | `NOT NULL`, `DEFAULT now()`                     |                         |

Constraints & indexes: `UNIQUE (notification_id, channel)`, index on `(status, next_run_at)`. `running` rows are claimed with `FOR UPDATE SKIP LOCKED` and recovered after a stale lease; completion requires the current `lock_token`. Delivery is at least once as documented in the architecture guide.

#### `ai_usage_limits` (`T43`)

| Column                     | Type          | Constraints / Default       | Notes                                    |
| -------------------------- | ------------- | --------------------------- | ---------------------------------------- |
| `id`                       | `uuid`        | PK, `defaultRandom()`       | Single-row or scoped config (`'global'`) |
| `scope`                    | `varchar(64)` | `NOT NULL`, `UNIQUE`        | `'global'` or `'teacher:<uuid>'`         |
| `daily_request_limit`      | `integer`     | nullable                    | Max AI runs per UTC day                  |
| `monthly_cost_limit_cents` | `integer`     | nullable                    | Monthly spend ceiling                    |
| `updated_at`               | `timestamptz` | `NOT NULL`, `DEFAULT now()` |                                          |
