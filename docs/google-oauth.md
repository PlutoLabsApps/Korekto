# Google OAuth 2.0 / OIDC — Design Proposal

> **Status: PROPOSAL ONLY — NOT IMPLEMENTED.** This document is a design proposal for
> issue #101. No code, no login button, no Google credentials, and no database change
> have been added. Implementation starts only after explicit approval of this proposal.
> The sections marked _Future_ describe what an approved implementation would do; none
> of it exists yet.

This proposal adds Google sign-in as an additional way to authenticate to the existing
Korekto account. It does not replace email/password login, does not create a parallel
account system, and does not change how authorization works.

Related documents:

- [Authentication](auth.md) — current email/password login, `nuxt-auth-utils` cookie
  sessions, `requireUser` / `requireRole`, CSRF protection
- [Architecture](architecture.md) — system context, layering, and security boundaries
- [Data model](data-model.md) — the `users` table (implemented) and planned tables
- [API contracts](api-contracts.md) — existing `/api/auth/*` and `/api/_auth/session`
  endpoints
- [Database](database.md) — Drizzle schema and forward-only migration rules
- [Deployment](deployment.md) / [Administrator guide](administrator.md) — environment
  variables and operations (to be updated only at implementation time)

## 1. Decision summary

| Question                     | Proposal                                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication method        | Google OAuth 2.0 Authorization Code Flow with PKCE, OIDC ID-token verification. Server-side code exchange only.                                                       |
| Session model                | Unchanged. A successful Google callback issues the same `nuxt-auth-session` cookie as password login, via the existing session issuance path.                         |
| Authorization                | Unchanged. `requireUser` / `requireRole` and the session plugin still load the user from the database and check `session_version` on every request.                   |
| Role assignment              | Never inferred from Google. `users.role` (`teacher` / `student`) is set only by the existing registration flow. Google claims contain no Korekto role.                |
| New accounts                 | Google sign-in does not auto-create an account. Unknown identities must complete registration (explicit role + confirmed name) before any session is issued.          |
| Existing accounts            | Linking is keyed on Google's stable `sub`, never on email alone. No silent auto-linking on first Google login. Linking requires an authenticated Korekto session.     |
| Passwords                    | Password login stays available. OAuth-only accounts would need a schema decision on `users.password_hash` (see §6) before implementation.                             |
| Feature flag                 | Disabled by default (`NUXT_GOOGLE_OAUTH_ENABLED=false`). Enabling without complete, valid configuration fails closed.                                                 |
| Credentials in this proposal | None. Placeholder examples only (§5). Real client credentials are created in Google Cloud Console only at implementation time.                                        |
| Unrelated Google integration | The Gemini AI provider (`NUXT_AI_*`, see [Architecture](architecture.md)) is a separate integration. Its API key is not an OAuth credential and must never be reused. |

## 2. Threat model and invariants

The following invariants must hold for any approved implementation. They are the
security contract of this proposal:

1. **No role from Google.** Google ID tokens carry `sub`, `email`, `email_verified`,
   `name`, and similar profile claims. None of these maps to `teacher` or `student`.
   A Google Workspace domain, a verified email, or a "teacher-like" display name must
   never grant teacher rights. Role changes happen only through the existing
   registration / account-management paths, which the current design does not expose
   for self-service role changes.
2. **Identity is `sub`, not email.** Email addresses can be changed, aliased, or
   re-registered at Google. The link between a Korekto account and a Google account is
   the immutable `sub` for that OAuth client. Login, linking, and unlinking all key on
   `(provider, sub)`.
3. **Email is not auto-trusted.** A Google login must present `email_verified=true`
   for any email-based step. Even then, a matching verified email does not silently
   merge accounts (see §4.3). Korekto account email addresses are never overwritten
   from a Google claim.
4. **Sessions are not bypassed.** The OAuth callback does not mint a new kind of
   session. It authenticates, then goes through the same `startUserSession` path as
   `POST /api/auth/login` and `POST /api/auth/register`. Deleting a user, bumping
   `users.session_version`, or rotating `NUXT_APP_SECRET` must invalidate Google-issued
   sessions exactly like password-issued ones.
5. **No credential leakage to the browser.** The client secret, authorization code,
   access token, ID token, `state`, `nonce`, and PKCE verifier never appear in
   `app/`, `shared/`, client bundles, URLs visible in history, or logs. The frontend
   may only navigate the browser to the Google authorization URL and return from the
   callback.
6. **No tokens stored.** The implementation must not persist Google access or refresh
   tokens. Korekto needs no Google API access after sign-in, so there is no need for
   `offline_access` or a refresh token. Tokens are exchanged, the ID token is
   verified, and the tokens are discarded.
7. **Consent is minimal.** Request only `openid email profile`. No Workspace, Drive,
   Classroom, or other scopes. No data is sent to Google beyond the standard
   authorization request.

## 3. Proposed flow (future)

### 3.1 Sign-in start

_Future endpoint (not implemented): `GET /api/auth/google`._

- Requires no Korekto session. Generates single-use `state` and `nonce`, a PKCE
  `code_challenge` (S256), and builds the Google authorization URL with
  `response_type=code`, `client_id`, the registered `redirect_uri`, `scope=openid
email profile`, and `code_challenge` / `state` / `nonce`.
- Stores `state`, `nonce`, and the PKCE verifier in a short-lived, `HttpOnly`,
  `Secure`, `SameSite=Lax` cookie scoped to the callback, so the callback can verify
  that the response belongs to this browser and this attempt. This is not a Korekto
  session and must not be readable by JavaScript.
- Redirects the browser to Google. If the feature is disabled or configuration is
  incomplete, the endpoint refuses (fail closed) and the login page shows no Google
  button.

### 3.2 Callback

_Future endpoint (not implemented): `GET /api/auth/google/callback`._

The server, in order:

1. Validates `state` against the stored value and rejects on mismatch, missing, or
   replayed state. Deletes the short-lived cookie on first use.
2. Exchanges the authorization `code` for tokens server-side, presenting the PKCE
   `code_verifier`, `client_id`, and `client_secret`. Never redirects tokens to the
   browser.
3. Verifies the ID token: signature against Google's JWKS, `iss` is Google's account
   issuer, `aud` equals this client's `client_id`, `exp`/`iat` are valid, and `nonce`
   matches the value issued in §3.1. Rejects unverified or mismatched tokens.
4. Checks `email_verified`. Unverified email blocks both login and registration.
5. Looks up the identity by `(provider='google', sub)`. Only then decides between
   login (§4.1), registration completion (§4.2), or linking (§4.3).

### 3.3 Session issuance

Only after §3.2 succeeds and an existing, authorized `users` row is resolved (login
or completed registration), the server issues the standard session cookie through the
existing path. The session contents, cookie flags (`HttpOnly`, `Secure`,
`SameSite=Lax`, 30 days), and the per-request `session_version` check remain exactly
as described in [Authentication](auth.md). No `secure.*` session data beyond what
password login already sets is introduced.

Logout is unchanged: `DELETE /api/_auth/session` clears the local cookie. Because no
Google tokens are stored, there is nothing to revoke at Google; the user can end the
Google grant separately in their Google account. Session revocation ("log out
everywhere") remains the `session_version` increment.

## 4. Registration and account-linking impact

### 4.1 Existing linked identity → login

If `(google, sub)` is already linked to a `users` row, the callback authenticates as
that user. The account's `role`, email, and name are taken from the database, never
from the Google profile. A linked identity whose user has been deleted or whose
account is disabled must fail like any other invalid login.

### 4.2 Unknown identity → registration completion (not auto-registration)

If the identity is not linked and no Korekto account may be created from it, the
callback must not create a `users` row and must not issue a session. Instead it
starts a registration-completion step that is functionally equivalent to
`POST /api/auth/register`, except the password is not collected:

- The user explicitly selects `teacher` or `student` — the same `USER_ROLES` choice
  as password registration. This selection is the only source of the new account's
  role.
- The user confirms their display name. A Google profile name may prefill the field
  but is not trusted as-is.
- The email is the Google-verified address; it must be unique under the existing
  `users.email` uniqueness rule. If it collides with an existing password account,
  the flow routes to §4.3 instead of creating a duplicate.
- The `users` row and the identity row are created in one transaction. Abandoning the
  step creates nothing. The session is issued only after the transaction commits.

This preserves the current rule that registration is an explicit act by the user,
including role selection, rather than a side effect of a third-party login.

### 4.3 Existing password account → explicit linking only

If a Google identity is presented for an email that matches a password account but
the identity is not linked:

- **No silent auto-link.** The callback does not merge the accounts on the strength
  of a verified email alone. Email-only linking would let an attacker who controls a
  Google account for a victim's address (or a recycled address) claim the Korekto
  account.
- The user is told an account with that email already exists and is sent to password
  login. After authenticating with the password, an authenticated user may link their
  Google identity from account settings: the server re-runs the Google flow, verifies
  the ID token, and binds `(google, sub)` to the already-authenticated `user_id`.
- Linking is rejected if the `sub` is already bound to a different user, if the
  requester is not authenticated, or if the verified email does not match the
  authenticated account. Linking never changes the account's role or email.
- Unlinking is symmetric: only the account owner, authenticated, may remove a
  linked identity. An OAuth-only account (no password) must set a password before
  unlinking its last identity, otherwise the user would lock themselves out.

### 4.4 Teachers and students

- **Teachers:** Google sign-in changes nothing about what a teacher can do. Teacher
  rights still come from `users.role='teacher'` plus class ownership/membership checks
  (`classes.teacher_id`, `class_teachers`). A Google Workspace account owned by a
  school does not prove teacher status, and a personal Gmail account must work the
  same way as a school one — the design must not privilege either.
- **Students:** same as teachers with `role='student'` and class-membership checks.
  Google sign-in must not bypass `class_members` enrollment or publication gating
  (`published_evaluations` only).
- **Minors / school accounts:** if a deployment enrolls minors, the deployment owner
  must confirm with their school's policy whether Google sign-in is permitted for
  those accounts before enabling the feature. The code cannot decide this; it is a
  deployment gate, not a technical one.

## 5. Credentials and configuration

No credentials are created by this proposal. The following are the **only** new
environment variables an approved implementation would introduce. They are listed
here so reviewers can see the shape before any Google Cloud project exists.

| Variable                          | Purpose                                                                                                           | Placeholder example (safe)                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `NUXT_GOOGLE_OAUTH_ENABLED`       | Feature flag. Default `false`; login page and endpoints stay off.                                                 | `false`                                            |
| `NUXT_GOOGLE_OAUTH_CLIENT_ID`     | OAuth 2.0 Web client ID from Google Cloud Console. Server-side only.                                              | `YOUR_GOOGLE_OAUTH_CLIENT_ID`                      |
| `NUXT_GOOGLE_OAUTH_CLIENT_SECRET` | OAuth 2.0 Web client secret. Server-side only; never in `app/`, `shared/`, client bundles, or logs.               | `YOUR_GOOGLE_OAUTH_CLIENT_SECRET`                  |
| `NUXT_GOOGLE_OAUTH_REDIRECT_URI`  | Exact callback URL registered in Google Cloud Console for this deployment. Must match the callback byte-for-byte. | `https://example.invalid/api/auth/google/callback` |

Rules for these variables, following the conventions in
[Administrator guide](administrator.md) and [Deployment](deployment.md):

- Private `runtimeConfig` only — never `NUXT_PUBLIC_*`, never exposed to Vue
  components. Adding them to `nuxt.config.ts` `runtimeConfig` and `.env.example` is
  part of the implementation, not of this proposal.
- `NUXT_GOOGLE_OAUTH_REDIRECT_URI` is deployment-specific. Development uses a
  localhost URI, production uses the public site URL. Both must be registered as
  separate authorized redirect URIs in Google Cloud Console. The implementation must
  refuse to start (production) or refuse the flow if the configured URI is missing or
  does not match a registered URI — it must not silently fall back to deriving a
  callback URL from request headers.
- Production must refuse to enable the feature with missing or placeholder
  credentials. A placeholder value in `.env.example` must never be treated as valid.
- Rotating the client secret invalidates in-flight flows only; existing Korekto
  sessions are unaffected (they depend on `NUXT_APP_SECRET`, not Google). Revoking
  the client in Google Cloud Console disables new sign-ins but does not log users
  out.
- Test credentials, if ever created, use a separate Google Cloud project / OAuth
  client and separate redirect URIs from production, and are never committed.

Creating the Google Cloud project, OAuth consent screen, and Web client is an
operator task for the implementation phase. The consent screen must be configured
for the real deployment (app name, support email, privacy policy URL, data-retention
disclosure) before any non-test user can sign in; Google may require verification
for the `email` scope on external apps. That verification is a deployment gate, not
something the code can work around.

## 6. Data model and migration design (future, approval-gated)

No migration ships with this proposal. An approved implementation would add, in this
order and only as separate reviewed migrations:

1. **`user_identities` table** (additive, new table):

   | Column             | Type          | Constraints / default                              | Notes                                                                  |
   | ------------------ | ------------- | -------------------------------------------------- | ---------------------------------------------------------------------- |
   | `id`               | `uuid`        | PK, `defaultRandom()`                              |                                                                        |
   | `user_id`          | `uuid`        | NOT NULL, FK → `users.id` (`ON DELETE CASCADE`)    | One user may link several identities; one identity belongs to one user |
   | `provider`         | `text`        | NOT NULL, restricted to known providers (`google`) | No generic free-form provider values                                   |
   | `provider_subject` | `text`        | NOT NULL                                           | Google `sub` — the stable identity key                                 |
   | `created_at`       | `timestamptz` | NOT NULL, `DEFAULT now()`                          |                                                                        |
   | `updated_at`       | `timestamptz` | NOT NULL, `DEFAULT now()`                          |                                                                        |

   Unique index on `(provider, provider_subject)`. No access/refresh tokens, no raw
   ID tokens, no profile pictures, no Google email copy — those are derivable or
   unnecessary. Account deletion removes identity rows with the user (cascade), so a
   deleted account's Google identity can never log back into a new account; a new
   registration with the same Google account would go through §4.2 again.

2. **`users.password_hash` nullability** — only if OAuth-only accounts are allowed.
   Today `password_hash` is `NOT NULL` (`0001_add_users.sql`). An OAuth-only account
   has no password hash. Making the column nullable is a schema change that must be
   reviewed as its own migration; password login must then fail cleanly (same
   generic 401 as unknown email) for accounts with no password hash, and account
   settings must offer "set password" before unlinking (§4.3). The alternative —
   requiring every Google-linked account to also set a password — avoids the schema
   change but weakens the value of OAuth sign-in. This choice is left for approval;
   the proposal does not pick it silently.
3. **No changes** to `users.role`, `users.email` uniqueness, `session_version`,
   `classes`, `class_members`, or any grading table. OAuth sign-in does not touch
   them.

Migration rules from [Database](database.md) apply: edit `server/db/schema.ts`,
run `npm run db:generate`, review the SQL, and commit schema + migration together.
The `user_identities` table is additive and does not break existing password
accounts, sessions, or grading flows. The `password_hash` nullability change is not
destructive in the data-loss sense, but it changes a login invariant and must be
reviewed as such. Both migrations are forward-only; rollback of a released migration
is by disabling `NUXT_GOOGLE_OAUTH_ENABLED` and revoking the Google client, not by
dropping tables.

## 7. Privacy, consent, and audit

- **What leaves Korekto:** the authorization request to Google (client ID, redirect
  URI, requested scopes, PKCE challenge). No Korekto data — names, grades, class
  data — is sent to Google.
- **What Google returns and what Korekto keeps:** `sub` (stored as
  `provider_subject`), verified email, and name at registration only. Profile
  pictures are not stored. Access/ID tokens are verified and discarded.
- **Consent text:** the login page (future) must state, in both `cs` and `en` via
  the existing i18n setup, that signing in with Google shares the user's Google
  account email and name with Korekto, that Korekto does not receive a password, and
  that the user can unlink Google in account settings. The Google consent screen
  itself is configured by the operator (§5).
- **GDPR / retention:** identity rows are personal data tied to the account. Export
  (T45) should include linked providers (not secrets); deletion removes identity rows
  with the account. Retention of identity rows beyond account deletion is not
  proposed.
- **Logging:** use `useLogger('auth')` per project rules. Log only the Korekto user
  ID and the provider on success, and a coarse failure category (e.g. `state_mismatch`,
  `token_verification_failed`, `unverified_email`) on failure. Never log codes,
  tokens, `state`, `nonce`, PKCE material, or Google profile data.
- **Audit trail:** linking and unlinking are account-security events. They should be
  recorded in the existing audit pattern (actor, action, target user, timestamp)
  without storing Google tokens or profile payloads. Grading-related audit
  (`evaluation_history`) is unaffected.

## 8. Testing plan (future)

No tests ship with this proposal. An approved implementation must include:

- Unit tests for ID-token verification (bad signature, wrong `aud`/`iss`, expired,
  wrong `nonce`), state/PKCE mismatch, and the identity-resolution decisions in §4
  (linked → login; unknown → registration only; email collision → link flow only).
- Tests proving role is never derived from Google claims, even when the profile
  suggests a teacher.
- Tests proving password login still works, OAuth-only accounts (if allowed) fail
  password login with the generic 401, and `session_version` revocation kills
  Google-issued sessions.
- E2E tests only against a dedicated test Google Cloud project with test users and
  localhost redirect URIs. Never against production credentials.

## 9. Rollout and approval gates

Implementation requires, in order:

1. Approval of this proposal, including the §6.2 password-hash decision and the §4.3
   no-auto-link decision.
2. Operator creates a Google Cloud project and OAuth client, registers the
   development redirect URI, and completes the consent screen for testing. Production
   credentials are created only after review.
3. Implementation behind `NUXT_GOOGLE_OAUTH_ENABLED=false`, with the migration(s)
   from §6 reviewed separately.
4. Updates to [Authentication](auth.md), [API contracts](api-contracts.md),
   [Data model](data-model.md), [Deployment](deployment.md), and
   [Administrator guide](administrator.md), plus `.env.example` and
   `nuxt.config.ts` runtime config.
5. Security review of the callback and linking flows, then a staged enablement:
   internal test users first, then a limited rollout, then general availability.

Until step 1, the only artifact for issue #101 is this document.

## 10. Out of scope

- Google Workspace admin / domain restriction, Classroom, Drive, or Calendar access.
- Refresh tokens, Google API access after sign-in, or syncing Google profile data.
- Social login for any other provider (Facebook, Apple, GitHub, …). The
  `user_identities` design is provider-shaped, but adding providers is a separate
  decision each.
- Changing how teachers and students are enrolled in classes.
- Any change to AI grading, OCR, object storage, or notifications.
