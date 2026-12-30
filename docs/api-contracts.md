# API Contracts

All API endpoints live under `/api/` as Nitro route handlers in `server/api/`.

## 1. Global conventions

- **Authentication & RBAC:** Handlers use `requireUser(event)` or `requireRole(event, 'teacher' | 'student')` (`server/utils/auth.ts`). Every resource handler also verifies ownership or class membership on the server.
- **Validation:** JSON endpoints validate payloads via `readValidatedJson(event, schema)` using shared Zod schemas from `shared/utils/`. Invalid `Content-Type` returns `415 errors.unsupportedMediaType` (except buffered file upload endpoints, which accept `multipart/form-data`).
- **CSRF protection:** `server/middleware/csrf.ts` rejects cross-site state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) with `403 errors.crossSite`.
- **Error envelope:** Nuxt/H3 errors carry `statusCode`, `message` (an `errors.*` i18n key), and optional `data.fieldErrors` for field-level `validation.*` keys.
- **New i18n keys required by these contracts:** `errors.invalidStateTransition`, `errors.notFound`, `errors.fileTooLarge`, `errors.rateLimited`, `errors.aiQuotaExceeded`, and `errors.aiTimeout` must be added to both `i18n/locales/cs.json` and `i18n/locales/en.json` with the first endpoint or worker that uses them.
- **Pagination:** Unbounded lists accept an opaque `cursor` and `limit` (default `50`, maximum `100`) and return `{ "items": [], "nextCursor": null }`. The cursor contains the last sort key and UUID. Stable order is `created_at DESC, id DESC` except history (`created_at ASC, id ASC`) and published results (`published_at DESC, id DESC`). Filters are part of the signed cursor and cannot change mid-pagination.
- **Atomic state transitions:** Every lifecycle mutation uses compare-and-swap: `UPDATE ... WHERE id = :id AND status = :expectedStatus` (with any additional documented preconditions), appends history, and writes related outbox/snapshot rows in one transaction. Zero changed rows returns `409 errors.invalidStateTransition`; no route relies on a prior read alone. Evaluation/file mutations that retain the current status lock the submission row `FOR UPDATE` and recheck its precondition inside the transaction, preventing a concurrent transition from racing the write.
- **Standard status codes:**
  - `200` / `201` / `204` — success
  - `400` — validation error (`errors.invalidInput`)
  - `401` — unauthenticated (`errors.unauthorized`)
  - `403` — wrong role, not owner/member, or cross-site (`errors.forbidden` / `errors.crossSite`)
  - `404` — resource missing or intentionally hidden by access check (`errors.notFound`)
  - `409` — uniqueness conflict or disallowed state transition (`errors.invalidStateTransition`)
  - `413` — upload exceeds byte limit (`errors.fileTooLarge`)
  - `415` — unsupported media type (`errors.unsupportedMediaType`)
  - `429` — rate limit or AI quota exceeded (`errors.rateLimited` / `errors.aiQuotaExceeded`)

---

## 2. Auth, profile, and GDPR (`T07`, `T08`, `T45`)

| Method   | Path                  | Access        | Issue | Description                                                                        |
| -------- | --------------------- | ------------- | ----- | ---------------------------------------------------------------------------------- |
| `POST`   | `/api/auth/register`  | Guest         | T07   | Register user (`toPublicUser` + session cookie)                                    |
| `POST`   | `/api/auth/login`     | Guest         | T07   | Log in (`toPublicUser` + session cookie)                                           |
| `GET`    | `/api/_auth/session`  | Public        | T07   | Current session user (verified via `sessionVersion`)                               |
| `DELETE` | `/api/_auth/session`  | Authenticated | T07   | Log out current browser                                                            |
| `GET`    | `/api/profile`        | `requireUser` | T08   | Return own `PublicUser` profile                                                    |
| `PATCH`  | `/api/profile`        | `requireUser` | T08   | Update own allowed fields (`name`, optional password change)                       |
| `GET`    | `/api/profile/export` | `requireUser` | T45   | Export personal data JSON (profile, memberships, own submissions/results, appeals) |
| `DELETE` | `/api/profile`        | `requireUser` | T45   | Delete/anonymize account and revoke sessions (`session_version + 1`)               |

`GET /api/profile` response 200:

```json
{ "user": { "id": "uuid", "name": "Jan Novák", "email": "jan@skola.cz", "role": "student" } }
```

`PATCH /api/profile` request / response:

```json
// Request
{ "name": "Jan Novák", "currentPassword": "...", "newPassword": "..." }

// Response 200
{ "user": { "id": "uuid", "name": "Jan Novák", "email": "jan@example.cz", "role": "teacher" } }
```

---

## 3. Classes and membership (`T09`, `T10`, `T48`)

| Method   | Path                                       | Access                         | Issue  | Description                                                                      |
| -------- | ------------------------------------------ | ------------------------------ | ------ | -------------------------------------------------------------------------------- |
| `GET`    | `/api/classes`                             | `requireUser`                  | T09/10 | Teachers: own classes; Students: joined active classes (`?includeArchived=true`) |
| `POST`   | `/api/classes`                             | `requireRole('teacher')`       | T09    | Create class with auto-generated `joinCode`                                      |
| `GET`    | `/api/classes/:classId`                    | Owner teacher or active member | T09/10 | Class summary (students see only class info, not full roster unless allowed)     |
| `PATCH`  | `/api/classes/:classId`                    | Owner teacher                  | T09    | Update `name`, `subject`, `schoolYear`, `joinCodeEnabled`                        |
| `DELETE` | `/api/classes/:classId`                    | Owner teacher                  | T09    | Delete class (rejected with `409` if submissions exist; use archive instead)     |
| `POST`   | `/api/classes/:classId/archive`            | Owner teacher                  | T48    | Archive (`{ "archived": true }`) or unarchive; archived classes are read-only    |
| `POST`   | `/api/classes/:classId/invite-code/rotate` | Owner teacher                  | T10    | Generate a new `joinCode`                                                        |
| `POST`   | `/api/classes/join`                        | `requireRole('student')`       | T10    | Join active, non-archived class via `{ "joinCode": "..." }`                      |
| `GET`    | `/api/classes/:classId/members`            | Owner teacher                  | T10    | List class members (`active` / `removed`)                                        |
| `DELETE` | `/api/classes/:classId/members/:memberId`  | Owner teacher                  | T10/48 | Mark member `removed` (preserves submission history)                             |

`POST /api/classes` request / response:

```json
// Request
{ "name": "4.B", "subject": "Matematika", "schoolYear": "2026/2027" }

// Response 201
{
  "class": {
    "id": "uuid",
    "name": "4.B",
    "subject": "Matematika",
    "schoolYear": "2026/2027",
    "joinCode": "K7M9P2XQ",
    "joinCodeEnabled": true,
    "archivedAt": null
  }
}
```

`POST /api/classes/join` response 201:

```json
{
  "class": {
    "id": "uuid",
    "name": "4.B",
    "subject": "Matematika",
    "schoolYear": "2026/2027",
    "archivedAt": null,
    "studentCount": 12
  }
}
```

`POST /api/classes/:classId/invite-code/rotate` response 200:

```json
{ "joinCode": "K7M9P2XQ" }
```

`GET /api/classes/:classId`: the owner teacher receives the class detail (`id`, `name`,
`subject`, `schoolYear`, `joinCode`, `joinCodeEnabled`, `archivedAt`) plus `studentCount`; an
active student member receives the class summary without `joinCode` (`id`, `name`, `subject`,
`schoolYear`, `archivedAt`, `studentCount`).

`GET /api/classes/:classId/members`: `{ "members": [...] }`, active members first (ascending
`joinedAt`) then removed members (descending `removedAt`); entries never include `passwordHash`.

---

## 4. Assignments, rubric criteria, and exports (`T11`, `T12`, `T49`)

| Method   | Path                                      | Access                         | Issue  | Description                                                     |
| -------- | ----------------------------------------- | ------------------------------ | ------ | --------------------------------------------------------------- |
| `GET`    | `/api/classes/:classId/assignments`       | Owner teacher or active member | T11    | List assignments in a class                                     |
| `POST`   | `/api/classes/:classId/assignments`       | Owner teacher (not archived)   | T11/12 | Create assignment with optional `criteria[]`                    |
| `GET`    | `/api/assignments/:assignmentId`          | Owner teacher or active member | T11/12 | Get assignment + criteria (`gradingNotes` omitted for students) |
| `PATCH`  | `/api/assignments/:assignmentId`          | Owner teacher                  | T11    | Update assignment fields                                        |
| `PUT`    | `/api/assignments/:assignmentId/criteria` | Owner teacher                  | T12    | Replace/reorder structured rubric criteria                      |
| `DELETE` | `/api/assignments/:assignmentId`          | Owner teacher                  | T11    | Delete assignment (blocked with `409` once submissions exist)   |
| `GET`    | `/api/assignments/:assignmentId/export`   | Owner teacher                  | T49    | Export approved/published results as CSV/JSON                   |
| `GET`    | `/api/classes/:classId/export`            | Owner teacher                  | T49    | Export class results overview as CSV/JSON                       |

`POST /api/classes/:classId/assignments` request:

```json
{
  "title": "Lineární rovnice",
  "description": "Vyřešte všechny tři rovnice včetně zkoušky.",
  "gradingNotes": "Udělte 1 bod za postup i při početní chybě.",
  "dueAt": "2026-12-15T23:59:59Z",
  "maxPoints": 10,
  "criteria": [
    { "name": "Úloha 1", "description": "Jednoduchá rovnice", "maxPoints": 3, "position": 1 },
    { "name": "Úloha 2", "description": "Zkouška", "maxPoints": 4, "position": 2 },
    { "name": "Úloha 3", "description": "Závorky", "maxPoints": 3, "position": 3 }
  ]
}
```

Validation rule: when `criteria` is non-empty, `sum(criteria.maxPoints)` must equal `assignment.maxPoints`.

`PATCH /api/assignments/:assignmentId` updates any subset of `title`, `description`, `gradingNotes`, `dueAt` (a `null` due date clears it) and `maxPoints`. A `maxPoints` sent with the PATCH must equal the sum of the assignment's existing non-empty rubric, else `400` with `fieldErrors.maxPoints: ["validation.assignmentCriteriaSum"]`.

`PUT /api/assignments/:assignmentId/criteria` returns `409` once any assignment criterion is referenced by AI suggestions, teacher evaluations, or published snapshots. After that point criteria cannot be added, edited, removed, or reordered; create a new assignment for changed grading semantics. Evaluation writes also validate in their transaction that every `criterionId` belongs to the submission's assignment and that the submitted ID set exactly matches that assignment's criteria.

The `PUT .../criteria` body may carry an optional `maxPoints`; the replaced rubric's sum is then validated against it and both are committed in one transaction, so an edited rubric and a new point total can never disagree. A changed `maxPoints` always travels with the request that persists it.

---

## 5. Submissions and file uploads (`T13`, `T14`, `T21`, `T51`)

All files are persisted in private Hetzner Object Storage via `useObjectStorage()`.

| Method   | Path                                                        | Access                       | Issue  | Description                                                                              |
| -------- | ----------------------------------------------------------- | ---------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| `GET`    | `/api/assignments/:assignmentId/submissions`                | Owner teacher                | T14    | Cursor-list submissions (`?status=` validated by `submissionStatusSchema`)               |
| `POST`   | `/api/assignments/:assignmentId/submissions`                | Owner teacher                | T13    | Buffered `multipart/form-data` upload for one submission (optional `studentId`)          |
| `POST`   | `/api/assignments/:assignmentId/submissions/bulk`           | Owner teacher                | T21    | Atomic buffered multi-file upload creating unassigned submissions                        |
| `PATCH`  | `/api/assignments/:assignmentId/submissions/assign`         | Owner teacher                | T21    | Atomically assign or correct multiple `uploaded` submissions                             |
| `POST`   | `/api/assignments/:assignmentId/submissions/upload-url`     | Owner teacher                | T13    | Create draft submission/file and return IDs + signed `PUT` URL + `objectKey`             |
| `POST`   | `/api/submissions/:submissionId/files/confirm`              | Owner teacher                | T13    | Verify uploaded S3 object & attach `submission_files` metadata                           |
| `GET`    | `/api/submissions/:submissionId/ocr`                        | Owner teacher                | T22    | Return persisted OCR extractions per confirmed image file (`files: []` before first run) |
| `POST`   | `/api/submissions/:submissionId/ocr`                        | Owner teacher                | T22    | Preprocess + OCR confirmed image files; re-run replaces stored text                      |
| `PATCH`  | `/api/submissions/:submissionId/assign`                     | Owner teacher                | T14/21 | Assign or correct one `uploaded` submission; active class member required                |
| `GET`    | `/api/submissions/:submissionId`                            | Owner teacher                | T26    | Full teacher workspace payload (files, AI runs, active evaluation, history, appeals)     |
| `GET`    | `/api/submissions/:submissionId/files/:fileId/download-url` | Owner teacher or own student | T13/34 | Return short-lived (`15 min`) signed `GET` URL                                           |
| `DELETE` | `/api/submissions/:submissionId`                            | Owner teacher                | T51    | Remove objects, then soft-delete submission/files while retaining audit history          |

Bulk upload (`T21`): `POST .../submissions/bulk` accepts 1–50 file parts by default, each at most 10 MiB and at most 500 MiB in total. `NUXT_PUBLIC_SUBMISSIONS_MAX_BATCH_FILES` changes the file-count limit for both UI and API; the total-byte limit is the configured count × 10 MiB. Every file is validated by its name, declared MIME type and magic bytes before storage. Each becomes one unassigned `uploaded` submission with one confirmed file. The entire batch is all-or-nothing: a validation error writes nothing, and a storage/database failure removes every object created by the request. Response 201 is `{ "submissions": [SubmissionDto] }` in multipart file order.

Bulk assignment (`T21`): `PATCH .../submissions/assign` accepts the body below. Every submission must belong to the path assignment and be in `uploaded`; every student must be an active class member. Duplicate submission/student IDs are rejected, as is a student who already owns another submission outside the batch. Row locks, assignment and conflict checks commit atomically, so no partial assignment survives an error. The two-phase update also permits swapping students between submissions in the same batch. Response 200 is `{ "submissions": [{ "id", "assignmentId", "studentId", "status" }] }` in request order.

```json
// Bulk assignment request
{
  "assignments": [
    { "submissionId": "uuid", "studentId": "uuid" },
    { "submissionId": "uuid", "studentId": "uuid" }
  ],
  "enqueueGrading": false
}
```

Direct-upload flow:

1. `POST .../submissions/upload-url` accepts `filename`, `mimeType`, `sizeBytes`, and optional `studentId`. It creates an `uploaded` draft submission and an unconfirmed `submission_files` row, then returns `submissionId`, `fileId`, `objectKey`, and the signed URL. The active-submission unique constraint applies when `studentId` is present.
2. The browser uploads directly to Object Storage.
3. `POST /api/submissions/:submissionId/files/confirm` accepts `{ "fileId": "uuid" }`. In one transaction it verifies that the file belongs to the path submission, the stored `objectKey` exists with the expected size, and the content passes magic-byte validation; only then does it set `confirmed_at`. Mismatches return `404` or the applicable validation error and never mark the file ready.
4. The retention worker deletes unconfirmed objects and soft-deletes their draft submissions 24 hours after creation. Buffered uploads create only confirmed files.

Both single and bulk assignment require `status = 'uploaded'` and return `409 errors.invalidStateTransition` otherwise. Existing assignments may be corrected only before processing; reassignment after grading or publication is not supported. `enqueueGrading` is accepted for forward compatibility but currently leaves submissions `uploaded`.

OCR extraction (`T22`): `POST /api/submissions/:submissionId/ocr` accepts an optional `{ "fileIds": ["uuid"] }` filter. For every confirmed image file it downloads the stored object, preprocesses it in memory (EXIF orientation, alpha strip, grayscale, autocontrast, long-edge cap), recognizes text with tesseract.js, uploads the derived PNG under a deterministic `<originalKey>-ocr.png` key (the original object is never overwritten), and upserts one `ocr_extractions` row per file — a re-run replaces the row in place. The response always reflects the submission's current persisted state: a filtered re-run (`fileIds`) still returns every persisted extraction of the submission, including files outside the filter. Errors: `409 errors.ocrNoFiles` (no confirmed image files in scope), `409 errors.ocrPdfUnsupported` (PDFs wait for the #23 vision path), `400 errors.ocrUnreadable` (corrupt bytes under a valid signature), `400 errors.invalidInput` (empty object), `500 errors.ocrFailed` (engine failure). `GET` returns `{ "submissionId", "files": [{ fileId, originalFilename, pageOrder, text, confidence, engine, extractedAt }] }`.

For `GET .../files/:fileId/download-url`, teachers must own the assignment. Students must own the submission and have a latest published snapshot (which remains available during re-review); otherwise return `404`. Every request verifies that `fileId` belongs to `:submissionId`, is confirmed, and has `deleted_at IS NULL`; unpublished/non-owned student access returns `404`.

`PATCH /api/submissions/:submissionId/assign` request / response:

```json
// Request
{ "studentId": "uuid", "enqueueGrading": false }

// Response 200
{
  "submission": {
    "id": "uuid",
    "assignmentId": "uuid",
    "studentId": "uuid",
    "status": "uploaded"
  }
}
```

---

## 6. AI grading, teacher review, and audit history (`T24`–`T29`, `T33`, `T42`, `T43`)

| Method | Path                                              | Access        | Issue     | Description                                                                 |
| ------ | ------------------------------------------------- | ------------- | --------- | --------------------------------------------------------------------------- |
| `POST` | `/api/submissions/:submissionId/grade`            | Owner teacher | T24/25/42 | Enqueue a `grading_job` (re-run creates a new `ai_grading_runs` version)    |
| `POST` | `/api/submissions/:submissionId/apply-ai-run`     | Owner teacher | T25/27    | Copy a specific `aiRunId` into `submission_evaluations`                     |
| `PUT`  | `/api/submissions/:submissionId/evaluation`       | Owner teacher | T27       | Save teacher edits to `recognizedText`, `overallFeedback`, and `criteria[]` |
| `POST` | `/api/submissions/:submissionId/approve`          | Owner teacher | T28       | Transition `needs_review -> approved` (validates point bounds)              |
| `POST` | `/api/submissions/:submissionId/reject`           | Owner teacher | T28       | Transition `needs_review` or `approved -> rejected` with `reason`           |
| `POST` | `/api/submissions/:submissionId/reopen`           | Owner teacher | T28/32    | Transition `approved`, `rejected`, or `published -> needs_review`           |
| `POST` | `/api/submissions/:submissionId/publish`          | Owner teacher | T29       | Transition `approved -> published` and emit `result_published` notification |
| `POST` | `/api/assignments/:assignmentId/publish-approved` | Owner teacher | T29       | Bulk-publish all `approved` submissions in an assignment                    |
| `GET`  | `/api/submissions/:submissionId/history`          | Owner teacher | T33       | Read immutable `evaluation_history` entries                                 |

`PUT /api/submissions/:submissionId/evaluation` request:

```json
{
  "recognizedText": "1) 2x + 3 = 11 -> x = 4",
  "overallFeedback": "Pěkná práce, příště nezapomeň na zkoušku.",
  "criteria": [
    {
      "criterionId": "uuid",
      "points": 3,
      "feedback": "Správný postup.",
      "uncertainResolved": true
    },
    {
      "criterionId": "uuid",
      "points": 3.5,
      "feedback": "Chybí zkouška.",
      "uncertainResolved": true
    }
  ]
}
```

State-transition and ownership preconditions:

- `PUT .../evaluation` and `POST .../apply-ai-run` require `submission.status = 'needs_review'` and otherwise return `409`; neither may edit approved/published results directly. `apply-ai-run` verifies in the same transaction that `aiRunId` belongs to `:submissionId`. Both enforce the assignment-criterion rules in §4.
- `POST .../grade` requires an assigned `studentId`, at least one confirmed non-deleted file, and transitions `uploaded | failed | needs_review | rejected -> queued`. The `rejected` edge additionally requires `rejection_code = 'evaluation'`. Job insertion and the status compare-and-swap are atomic; the partial active-job unique index returns `409` for concurrent or duplicate `pending`/`running` jobs (`T42`).
- `POST .../approve` atomically requires `needs_review`; `POST .../reject` requires `needs_review` or `approved` and stores a `rejectionCode` of `file_quality`, `wrong_assignment`, or `evaluation` plus teacher-only `reason`.
- `POST .../publish` uses `UPDATE submissions SET status = 'published', publication_version = publication_version + 1 ... WHERE id = :id AND status = 'approved'` and returns `409` on zero rows. In that transaction it copies the working evaluation and all criteria into a new published snapshot, appends history, and inserts `result_published:<submissionId>:<newPublicationVersion>` notification/outbox rows. `submissions.status` is the sole approval precondition.
- `POST .../publish-approved` locks all candidate rows, verifies every candidate is still `approved`, and applies the single-publish transaction to all items. It is all-or-nothing: any changed/ineligible row aborts the whole request with `409` and no snapshots or notifications are written; success returns the published IDs and versions.
- `GET .../history` uses the global cursor convention with chronological ordering.

---

## 7. Student results and appeals (`T30`, `T32`, `T50`)

| Method  | Path                                     | Access                           | Issue  | Description                                                                           |
| ------- | ---------------------------------------- | -------------------------------- | ------ | ------------------------------------------------------------------------------------- |
| `GET`   | `/api/student/results`                   | `requireRole('student')`         | T30    | Cursor-list own work; grades come only from the latest published snapshot             |
| `GET`   | `/api/student/results/:submissionId`     | `requireRole('student')` (owner) | T30/34 | Return latest published snapshot, file links, appeal (`404` if none or not owner)     |
| `POST`  | `/api/submissions/:submissionId/appeals` | `requireRole('student')` (owner) | T32    | Appeal a currently `published` submission once over its lifetime (`409` on duplicate) |
| `GET`   | `/api/submissions/:submissionId/appeals` | Owner teacher or own student     | T32    | Cursor-list appeals for the submission                                                |
| `PATCH` | `/api/appeals/:appealId`                 | Owner teacher                    | T32/50 | `open -> under_review -> accepted` or `dismissed`, with `teacherResponse`             |

Published snapshots remain readable when a submission is reopened; the response clearly identifies the snapshot's `publicationVersion` and `publishedAt`, while working edits remain hidden. Re-publication creates a new snapshot/version and sends one new notification. A lifetime `UNIQUE (submission_id)` on appeals means a resolved appeal cannot be reopened or replaced after re-publication.

For `PATCH /api/appeals/:appealId`, direct resolution from `open` returns `409`. Accepting requires `under_review` and a currently `published` submission; one transaction compare-and-swaps the appeal to `accepted`, the submission to `needs_review`, appends history, and emits `appeal_resolved:<appealId>`. Dismissal only resolves the appeal and emits its notification. Any precondition failure rolls back all writes with `409`.

---

## 8. Notifications and preferences (`T31`, `T46`)

| Method  | Path                             | Access                | Issue | Description                                           |
| ------- | -------------------------------- | --------------------- | ----- | ----------------------------------------------------- |
| `GET`   | `/api/notifications`             | `requireUser`         | T31   | Cursor-list user's notifications (`?unreadOnly=true`) |
| `POST`  | `/api/notifications/:id/read`    | `requireUser` (owner) | T31   | Mark single notification read                         |
| `POST`  | `/api/notifications/read-all`    | `requireUser`         | T31   | Mark all notifications read                           |
| `GET`   | `/api/notifications/preferences` | `requireUser`         | T46   | Get `notification_preferences`                        |
| `PATCH` | `/api/notifications/preferences` | `requireUser`         | T46   | Update channel/event notification flags               |

---

## 9. Health and operations (`T06`, `T43`)

| Method | Path            | Access                   | Issue | Description                                                    |
| ------ | --------------- | ------------------------ | ----- | -------------------------------------------------------------- |
| `GET`  | `/api/health`   | Public                   | T06   | DB readiness (`200 { status: "ok", database: "ok" }` or `503`) |
| `GET`  | `/api/ai/usage` | `requireRole('teacher')` | T43   | Teacher's AI usage summary & remaining quota status            |
