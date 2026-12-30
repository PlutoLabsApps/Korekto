# User guide

This guide describes the version of Korekto implemented on this branch
(issue #38, labelled "0.2.0"). It covers the workflows exactly as they are
implemented: teacher and student accounts, classes, assignments, the
review → approve → publish grading flow, results, appeals, notifications and
the profile. Where a workflow is intentionally blocked or gated, that is
stated explicitly.

Korekto is an AI-assisted grading tool with mandatory teacher review: the AI
produces a suggestion, but only a teacher can approve, reject or publish a
result. Nothing becomes visible to a student until a teacher publishes it.

The interface is available in Czech (`cs`, the default) and English (`en`).
Screenshots referenced below are captured in Czech; the steps are the same in
both languages.

## Accounts

- Register with an email and password, choosing the role **teacher** or
  **student** at registration. The role is fixed for the account.
- Log in at `/login`. There is no self-service password reset flow; a logged-in
  user can change the password from the profile (see [Profile](#profile)).
- After login, teachers land on `/teacher` and students on `/student`.
  Navigation is role-scoped: a student cannot open teacher pages and vice
  versa.

## Teacher workflows

### Dashboard

`/teacher` shows aggregate statistics for the teacher's classes and
assignments. From there the teacher can open their classes and assignments.

### Classes

- Create a class at `/teacher/classes` ("New class"): name, subject/topic and
  school year are required. Creating a class generates an **8-character join
  code** (letters and digits), shown on the class detail page.
- Share the join code with students and co-teachers. Teachers join from
  `/teacher/classes` ("Join a class"). The code can be hidden/shown on the
  invite card and **rotated** (a new code replaces the old one) from the class
  detail page. Rotating invalidates the previous code.
- Class detail (`/teacher/classes/:id`) lists all teachers, members and the
  class's assignments, and allows editing the class (name/subject/school year).
  Joined teachers share teaching access; only the owning teacher can delete
  the class.
- **Pending students:** the class page lets a teacher pre-register expected
  students who have not yet created an account. When such a student registers
  and joins, the teacher links the pending entry to the real account from the
  same section; unlinked entries can be removed. A pending entry on its own
  does not grant access.

### Assignments

- Create an assignment from the class page or the teacher dashboard: name,
  total points, due date/time, and a description. Assignments also carry a
  **criteria list** — each criterion has a name, a point value and a grading
  rubric. The criteria point values must sum to the assignment's total points.
- A teacher may upload assignment material and ask the AI to draft criteria
  from it; the draft still has to be reviewed and confirmed by the teacher
  before the assignment is created.
- Criteria can be edited only while no AI-suggestion content references them.
  Once an AI grading run has produced a suggestion against a criterion,
  criteria are locked for that assignment and the assignment must be
  recreated for changed grading semantics. Note: `docs/api-contracts.md`
  describes a broader lock (teacher evaluations and published snapshots also
  blocking criteria changes), but the server currently enforces only the
  AI-suggestion part — the broader lock is a known gap between the contract
  and the implementation, flagged for follow-up.
- Assignments can be edited and deleted from the assignment detail page
  (`/teacher/assignments/:id`).

### Submissions and grading

Work does not arrive from students directly. The teacher uploads the student's
work (scanned paper, photos, or other files) on the assignment detail page
and then **assigns the submission to a specific student** in the class. Until
it is assigned, the submission is unlinked. Uploads are limited in size and to
supported file types.

The review workspace (`/teacher/assignments/:id/review/:submissionId`)
contains:

- the uploaded files, OCR of handwritten work, and any AI grading runs;
- the AI's suggested evaluation against the assignment criteria;
- the teacher's own evaluation, which the teacher edits and saves. Applying an
  AI run copies its suggestion into the working evaluation; approving requires
  a saved evaluation, so an applied suggestion must not be left as unsaved
  edits;
- **Approve** (accept the evaluation for publication) or **Reject**;
- **Publish** — only after approval. Publishing freezes a snapshot of the
  evaluation and makes the result visible to the student. A teacher can also
  publish all approved submissions of an assignment at once from the
  assignment page.

Publishing is a separate, deliberate step: an approved-but-unpublished result
is invisible to the student. A published submission can be reopened for
re-review; the previously published snapshot stays readable by the student
until a new version is published.

### Appeals

When a student appeals a published result, the appeal appears in the teacher's
appeals queue (`/teacher/appeals`). Appeals can be filtered by status
(open, under review, accepted, dismissed). Handling is staged:

1. Move the appeal to **under review**.
2. Then either **accept** it (with a teacher response) — this sends the
   submission back for re-review — or **dismiss** it (with a teacher response).

Appeals cannot be resolved directly from "open", and an appeal cannot be
reopened once resolved.

## Student workflows

### Joining a class

- A student registers, then joins a class at `/join` using the 8-character
  code shared by the teacher. Joining is possible only with a valid, current
  code.
- The student dashboard (`/student`) lists the student's classes and their
  published results.

### Results

- A result appears only after the teacher **publishes** it. Until then the
  dashboard shows the empty-results state, even if the teacher has already
  approved the grading internally.
- Result detail (`/student/results/:id`) shows the published snapshot —
  grades per criterion, the total, and the publication version/time. If the
  submission is reopened for re-review, the last published snapshot remains
  visible and is labelled as such.
- The student can download their own uploaded files from the result detail
  page (only once a published result exists).

### Appeals

- A student may appeal a published result once, from the result detail page,
  by giving a reason. The appeal is then visible to the teacher in the
  appeals queue.
- After the teacher responds, the appeal status and the teacher's response are
  shown on the result detail page. An appeal that has been resolved cannot be
  reopened or replaced, including after re-publication.

## Notifications

Both roles receive in-app notifications (for example when a result is
published or an appeal is resolved). They appear in the notification bell in
the header, with an unread badge. Opening the panel lists notifications;
individual notifications and all notifications can be marked as read. There is
no email notification channel in the current version.

## Profile

`/profile` is available to both roles:

- change the display name;
- change contact information (free-text contact details); the account email
  address is not editable;
- upload or remove an avatar;
- change the password at `/profile/password`.

## Screenshots

Key screens are captured by the Playwright UI-screenshot suite
(`tests/e2e/ui-screenshots.spec.ts` and
`tests/e2e/ui-screenshots-auth.spec.ts`). Captures are written locally under
`test-results/ui-screenshots/<run-id>/<test-id>/` (gitignored) and, when an
operator opts in with `E2E_UI_TESTS_UPLOAD=1` plus the
`UI_TESTS_OBJECT_STORAGE_*` credentials, uploaded to the Hetzner `ui-tests`
bucket for visual review. No screenshot binaries are committed to git; this
guide therefore references captures by slug only:

| Capture slug                                                                      | Screen                                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `auth-login`, `auth-register`                                                     | Login and registration                                                   |
| `teacher-dashboard`                                                               | Teacher dashboard                                                        |
| `teacher-class-detail`                                                            | Class detail with join code                                              |
| `teacher-assignment-detail`                                                       | Assignment detail with criteria                                          |
| `teacher-assignment-submissions`, `teacher-assignment-assigned`                   | Uploaded work, then assigned to a student                                |
| `teacher-review-empty`, `teacher-review-ai-suggestion`, `teacher-review-approved` | Review workspace before grading, with AI suggestion, after approval      |
| `student-dashboard-empty`, `student-dashboard-joined`                             | Student dashboard before and after joining a class                       |
| `student-dashboard-after-approval`                                                | Student dashboard after approval but before publication (no results yet) |
| `teacher-profile`                                                                 | Profile page                                                             |

Running the suite:

```bash
docker compose up -d db
npm run test:e2e -- tests/e2e/ui-screenshots-auth.spec.ts tests/e2e/ui-screenshots.spec.ts
```

The suite is desktop-only for these captures (the mobile project skips them)
and runs serially, because each step builds on the previous step's fixture.
See `docs/e2e.md` for the full E2E setup. Screenshots from a run can be
reviewed, compared against approved baselines and approved/rejected in the
dev-only visual-review surface (`/dev/visual-review`); see
`docs/visual-review.md`.

## Related documentation

- `docs/api-contracts.md` — endpoint contracts and state transitions.
- `docs/auth.md` — authentication and authorization rules.
- `docs/e2e.md` — running the E2E and screenshot suites.
- `docs/visual-review.md` — screenshot capture, comparison and approval.
- `docs/administrator.md` — deployment and operations.
