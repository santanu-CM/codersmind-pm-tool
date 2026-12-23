# Decisions

Canonical log for project decisions not already locked in `PROJECT.md`. Do not copy these into `STATUS.md` — link here instead.

- 2026-12-23 — Invites can be resent and cancelled by admins and managers, only
  while pending; managers cannot act on admin invites, as when inviting.
  **Resend** replaces the token on the same row and restarts `INVITE_EXPIRES_IN`
  (72h), so the old link becomes `INVITE_TOKEN_INVALID`. It is saved and
  published in one transaction: if the email cannot be queued, the old link
  keeps working. **Cancel** sets `revoked`; the row stays and the email can be
  invited again. Both write an audit row (`invite.resent`, `invite.revoked`),
  never the token. Limits per user: resend 10/min, cancel 30/min. Accepting now
  claims the invite atomically, so it cannot be both accepted and cancelled.
  Expired invites have no buttons: send a new invite, which was already allowed.
- 2026-12-23 — Using one password reset link cancels the user's other unused
  links (`expires_at` set to `created_at`; they return
  `AUTH_RESET_TOKEN_INVALID`). `used_at` stays set only on the link really used.
- 2026-12-23 — Go services report their build on `GET /version` (`commit`,
  `source`). `node scripts/go-services.mjs` compares that with the checkout and
  rebuilds only outdated running containers, after listing them and asking
  (`--check` only reports, `--yes` does not ask). `source` is a hash of the files
  that end up in the image, so uncommitted edits count and unrelated commits do
  not. Images built without the script report `unknown` and count as outdated.
- 2026-12-23 — The overdue report may show assignee names to clients: they
  already see assignees on tasks and boards.
- 2026-12-23 — Changing the completion column updates its tasks. Marking a
  column Done sets `completed_at` on its live, incomplete tasks; removing the
  mark, directly or because another column takes it over, clears it. This
  matches moving a task. Each affected task gets a `task.updated` history row
  (`field: completedAt`, with the previous date, so nothing is lost when a task
  is reopened). Saving a column without changing the mark touches no tasks.
  Column changes lock the project's columns, and adding or moving a task waits
  for them. No email or live event is sent per task.
- 2026-12-23 — Dependency links are checked for cycles and inserted under one
  lock on the project row, so two simultaneous requests cannot form a loop.
- 2026-12-23 — Accounts must not be discoverable. Login does the same bcrypt
  work for unknown, deleted and passwordless accounts. A password-reset request
  checks Redis before looking up the email, so during an outage every email
  gets the same 500. Response times match too: the email lookup runs the same
  queries whether or not the user exists, and reset requests take at least
  150 ms (measured: known and unknown within 0.1 ms).
- 2026-12-23 — A password reset link is claimed atomically and works once, even
  for simultaneous requests; the rest get `AUTH_RESET_TOKEN_USED`.
- 2026-12-23 — Limits added per IP: password-reset confirm 10/min, refresh and
  logout 300/min (every page load refreshes and an office shares one IP). Per
  user: activate/deactivate member 30/min. The web app signs out only when the
  server rejects the session (401), not when a refresh is rate limited or the
  server is unreachable.
- 2026-12-23 — Rate limits count per signed-in user, not per IP. Supersedes
  the client-IP keying in the 2026-10-23 and 2026-11-14 entries, because an
  office behind one IP shared a single allowance. Limits are unchanged (30/min
  per route for most writes, 10/min for login and invites). The access token is
  verified before it is trusted, so a missing, expired or forged token counts
  against the IP. Login, password-reset request and invite accept stay per IP
  even when a token is sent. Keys: `pm.ratelimit:{METHOD}{route}:user:{userId}`
  or `…:ip:{clientIp}`. `TRUST_PROXY=true` is still required behind Nginx.
- 2026-12-23 — Invites are saved and published in one transaction (invite user,
  and create organization with its first admin). The raw token exists only in
  the event, so an invite whose event failed could never be accepted yet still
  blocked a new one. Now a failed publish returns 500 and saves nothing. The
  reverse case (published, then the commit fails) sends a dead link, and is
  accepted as far rarer.
- 2026-12-23 — Due-date reminders: the `due_date_reminder_sends` row is
  committed only after the publish succeeds, so failures retry on the next
  15-minute run (at-least-once; a duplicate is possible only if the commit
  itself fails). Reminders go only to assignees who can still see the task:
  active org member, live user and project, and admin/manager or a
  `project_members` row. Same rule as the API and realtime-service.
- 2026-12-23 — API Redis connections use `disableOfflineQueue`: while Redis is
  down commands fail at once instead of queueing, so requests do not hang.
  Best-effort events published during an outage are therefore lost (logged as
  `event_publish_failed`), not delivered later.
- 2026-11-14 — API rate limiting is Redis-backed and CORS is an explicit
  allow-list. **Rate limiting:** `@fastify/rate-limit` now uses a small custom
  store on the existing node-redis client (one atomic Lua script: INCR, expiry
  on the first hit) instead of in-memory counters, so limits are shared by
  every API instance and survive restarts — required by Section 3c (stateless
  API, 2+ instances). Keys: `pm.ratelimit:{METHOD}{route}:{clientIp}`. Chosen
  over the plugin's built-in Redis store because that needs `ioredis` (a second
  Redis client library). Redis unreachable → the request is allowed and
  `rate_limit_store_failed` is logged (`skipOnError`): an outage must not take
  login and every write down, at the cost of no throttling while Redis is
  down. Client identity is still the IP, so `TRUST_PROXY=true` is required
  behind Nginx. **CORS:** new dependency `@fastify/cors`, registered only when
  `CORS_ALLOWED_ORIGINS` lists exact origins; empty (the default, and correct
  for same-origin Vite proxy / Nginx) sends no CORS headers. Wildcards, paths
  and non-http(s) values are rejected at startup; credentials stay disabled
  (bearer token, no cookies).
- 2026-11-14 — SMTP daily limit: account emails bypass the soft limit.
  Revises the 2026-09-23 hard-stop for two event types only.
  `password_reset_requested` and `invite_created` are still sent after
  `SMTP_DAILY_LIMIT` (1800) until `SMTP_DAILY_LIMIT + SMTP_DAILY_AUTH_RESERVE`
  (default 150 → 1,950, under Workspace's ~2,000/day); they count toward the
  day's total, log WARN `smtp_daily_limit_bypassed_for_account_email` and
  increment `notification_emails_limit_bypassed_total`. Reason: without them a
  user cannot sign in and there is no in-app fallback, whereas task/due-date/
  discussion emails duplicate an in-app notification and stay hard-stopped.
  `SMTP_DAILY_AUTH_RESERVE=0` restores the old behaviour. Digests / next-day
  queue remain deferred.
- 2026-11-14 — Task attachments carry an explicit `kind` (`file` | `comment`),
  set once at upload from `purpose` and never changed (migration
  `20261114120000_task_attachment_kind`). Supersedes the 2026-09-18 rule that
  the Files section is `comment_id IS NULL`: that let a comment upload that was
  never linked — an abandoned draft, a row orphaned when its comment was deleted
  (FK `ON DELETE SET NULL`), or a client calling complete without `purpose` —
  appear as a task File and become proofable, bypassing “clients cannot add
  task Files”. Now: Files list and proofing use `kind = file`; comments can
  link only `kind = comment` rows; a proof version is always `file`. SQL CHECKs
  enforce both (`task_attachments_file_not_on_comment`,
  `task_attachments_proof_version_is_file`) — SQL-only, keep them if
  `prisma migrate dev` proposes a drop. Clients may delete their own unlinked
  draft (previously impossible, so a cancelled comment left a stray File).
  Backfill: linked → comment; unlinked and uploaded by a client and never used
  as a proof → comment; every other unlinked row → file (unchanged behaviour;
  old member drafts cannot be told apart from real Files uploads). DB default
  is `file` only so an API instance on the previous release keeps working
  while the migration is applied; current code always sets `kind`. Orphaned
  comment uploads keep their row (and storage key) for the future
  `file_cleanup` job.
- 2026-11-14 — Realtime delivery is project-scoped (supersedes the “org-wide
  board events reach every connection in the org” behaviour). Chosen design:
  realtime-service reads project membership from Postgres (read-only
  `DATABASE_URL`, small pool, simple exec mode for PgBouncer) and caches the
  allowed-user set per `(orgId, projectId)` for `REALTIME_MEMBERSHIP_TTL`
  (default 30s). Rule mirrors the API: active org admin/manager see all live
  projects; member/client need a `project_members` row; disabled members and
  deleted users/projects get nothing. Personal events (assignee/recipient)
  are unchanged and need no lookup. **Fail closed:** no `projectId` or a
  failed lookup → delivered to nobody (`realtime_events_dropped_project_scope_total`).
  Rejected alternatives: project ids in the SSE ticket (membership changes
  only apply on reconnect; URL length with many projects) and Redis membership
  sets maintained by the API (every membership write path must stay in sync).
  Consequence: realtime-service now depends on Postgres at startup. Also
  2026-11-14: `task_updated` no longer carries `title`.

- 2026-10-29 — **Discussion Slice G — design lock + implementation** (Discussion × Proofing;
  **Option A: full P0c parity** on discussion files). **Status:** API/runtime/SSE
  verification **pass** (`verify-discussion-slice-g.ts` **15/15** incl. 429 +
  trashed writes; API vitest 97/97; Go `realtime-service` tests; F1/F2/P0a
  regressions). **Browser acceptance** partially done (approve/reject, private
  404, multipage PDF shell); **interactive annotate + upload UI** still required
  before G **CLOSED** (`scripts/seed-discussion-g-acceptance.ts`). Depends on closed
  **P0a/b/c** and **F1/F2**. **Unchanged by G:** Task Files
  proofing (`TaskAttachment`, task routes, `proof_annotation_changed` /
  `proof_file_uploaded` payloads and names); F1/F2 upload/link/delete/preview
  rules; task **comment** attachments → `PROOF_NOT_SUPPORTED`; optional
  pin/approval **notifications** (out of G); Slice **H**.

  1. **Architecture (B1):** Discussion-scoped proof on **linked**
     `discussion_message_attachments` only. Extend that table with P0c fields:
     `version`, `approval_status`, `proof_root_id` (self-FK; v1 NULL), unique
     `(org_id, proof_root_id, version)` for v2+, `annotation_seq`,
     `approval_decided_by_user_id`, `approval_decided_at`. New table
     `discussion_proof_annotations` (same geometry/kind/page constraints as
     `proof_annotations`), composite FK to
     `(attachment_id, org_id, project_id, discussion_id)`. Do **not** fake
     `task_id`; do **not** generalize the existing `proof_annotations` →
     `task_attachments` FK.

  2. **Eligibility:** Proof when `message_id` IS NOT NULL and
     `content_type` is `image/*` or `application/pdf` (GIF included). Drafts
     or non-proofable types → `DISCUSSION_PROOF_NOT_SUPPORTED` (400) or
     `DISCUSSION_ATTACHMENT_NOT_FOUND` (404) per F visibility. Caller must
     pass `requireReadableDiscussion`; private non-participant → 404
     `DISCUSSION_NOT_FOUND` (Slice D).

  3. **Topic lifecycle:** **Read** proof/annotations on readable active,
     archived, or trashed topics. **Writes** (annotate, resolve, approve,
     version upload) only when `requireWritableDiscussion` succeeds (not
     archived, not trashed) → else 409 `DISCUSSION_ARCHIVED` /
     `DISCUSSION_TRASHED`.

  4. **API** (base
     `/api/v1/orgs/{orgId}/projects/{projectId}/discussions/{discussionId}/attachments/{attachmentId}`):
     `GET …/proof`; `GET/POST …/annotations`; `PATCH/DELETE …/annotations/{id}`;
     `PUT …/approval`; `POST …/versions/uploads` + `POST …/versions` (P0c
     semantics). Annotation writes **30/min per route** (IP). No response
     includes `r2Key`. OpenAPI slice documents routes when implemented.

  5. **P0c mutability (full parity):** Annotate/edit only on **latest
     pending**; older or **decided** versions read-only; new work via version
     upload from **latest** (including after approve/reject). Approval on
     latest pending only; `approved` | `rejected` final.

  6. **Permissions** (org role + gates above; F attachment **file** delete
     unchanged): **View** — discussion-readable roles + private rules.
     **Annotate** — admin | manager | member | client when topic writable and
     latest pending. **Edit annotation body** — author. **Delete annotation** —
     author or admin | manager. **Resolve/reopen** — author; admin | manager |
     member on any. **Approve/reject** — admin | manager | client on latest
     pending. **Upload new version** — admin | manager | member (not client).
     Moderators still **cannot** add/remove message files per F1 (proof does
     not widen file edit rights).

  7. **Message attachment list UI:** Show **one chip per proof family** — the
     **latest version** row only (by `proof_root_id` lineage, same rule as Task
     Files list). Older versions are reached only via the **proofing version
     switcher**. Uploading a new proof version must **not** add a second
     top-level attachment chip on the message.

  8. **Frontend route:**
     `/projects/:projectId/discussion/:discussionId/proof/:attachmentId`.
     Reuse P0 stages (`ProofStage` / `ProofPdfStage`); **Open in proof** on
     proofable linked files; approval badge on the latest chip; return to the
     topic. i18n via `discussion` + `proofing` namespaces.

  9. **Realtime (new, ID-only):** `discussion_proof_annotation_changed`
     `{ orgId, projectId, discussionId, attachmentId, annotationId, change,
     actorUserId }`; `discussion_proof_file_uploaded` on version create
     `{ orgId, projectId, discussionId, attachmentId, proofRootId, version,
     contentType, uploadedByUserId }`. Add both to realtime-service allow-list.
     **Do not** change task `proof_annotation_changed` / `proof_file_uploaded`.

  10. **Audit:** `discussion_proof.annotation.created|updated|resolved|deleted`,
      `discussion_proof.approval_changed`, `discussion_proof.version_created`.
      F attachment audit actions unchanged. No notification types for G.

  11. **Deletion & storage:** Attachment delete (F) or message/tree delete removes
      the **whole version family** (DB cascade on annotations, then best-effort
      R2 delete for all family keys). Message delete must collect every row in
      each doomed family before storage cleanup. Failures logged with ids only.

  12. **Verification (when implemented):** `verify-discussion-slice-g.ts` +
      unit/isolation tests; regression F1/F2 + `verify-proofing-p0a.ts` (comment
      gate intact). **Acceptance:** private 404; archive/trash write block;
      annotate image/PDF; version switcher preserves v1 marks; approve locks;
      message list shows latest chip only; SSE refreshes discussion proof queries;
      tenant isolation on proof routes.

- 2026-10-24 — **Proofing P0c CLOSED** (Task Files versions + per-version
  approval). **Model:** `task_attachments.proof_root_id` self-FK; v1 root
  `proof_root_id` NULL; unique `(org_id, proof_root_id, version)` for v2+;
  annotations stay on the attachment row they were created on. **Files list:**
  latest version per family only. **Mutability:** annotate/edit only on latest
  **pending**; decided or older versions read-only; further changes via
  `POST …/versions/uploads` + `POST …/versions` from latest (including after
  approve/reject). **Approval:** `PUT …/approval` on latest pending only;
  `approved` | `rejected` is final; roles admin | manager | client. **Delete:**
  Task Files delete removes the whole family (DB then best-effort R2 keys).
  **API:** extended `GET …/proof` with `proofRootId`, `isLatest`, `versions[]`,
  `canApprove`, `canUploadVersion`. **Realtime:** new versions emit existing
  `proof_file_uploaded` (no approval event). **Web:** version switcher,
  approve/reject, upload-new-version control on `ProofPage`. **Runtime verifier:**
  `scripts/verify-proofing-p0a.ts` — **24/24 PASS** (2026-10-24) including P0c
  gates (fix: decided-version annotation POST must target the latest attachment
  id, not v1). **Browser (2026-10-24, Vite `127.0.0.1:5173` → API `3010`):**
  version switcher v1↔v2; v1 annotation preserved when viewing older version;
  read-only banner + no Pin/Box on non-latest; client Approve on v2 → Approved +
  read-only; task Files list shows one latest row (`p0c-v2.png`); after family
  delete, Files shows “No files yet.”; PDF proof renders **2** canvases (P0b
  regression). **Not browser-automated:** file-input upload (Cursor MCP blocks
  `DOM.setFileInputFiles`) and task-panel Delete menu click — those flows are
  covered by the runtime verifier + API. P0a/P0b remain CLOSED.

- 2026-10-23 — **Proofing P0b CLOSED** (Task Files PDF proofing). Reuses P0a
  annotation APIs, permissions, audit, Redis/SSE events, presigned view URLs,
  and tenant isolation. **Scope:** `pdfjs-dist` on `ProofPdfStage` (lazy
  render visible ±1 page); per-page normalized coordinates; sidebar shows page
  numbers; Task Files menu opens proof for PDFs; comment attachments stay
  `PROOF_NOT_SUPPORTED`. **API:** `application/pdf` is proofable;
  `maxPageForContentType` = 1 for images, `MAX_ANNOTATION_PAGE` for PDFs.
  **Out of scope (P0c):** file versions, approval workflow, version switcher,
  Discussion attachments. **Local dev:** presigned GET hits MinIO on
  `:9000` — browser needs CORS + `ExposeHeaders` for PDF.js Range requests;
  **CORS (local MinIO RELEASE.2025-04):** `mc cors set` requires **S3 XML**
  (`infra/local/minio-cors.xml`), not JSON. Bucket `mc cors set` on this
  server/mc pair still returns *“functionality that is not implemented”* — use
  **server-level** `MINIO_API_CORS_ALLOW_ORIGIN` (comma-separated Vite origins
  in `docker-compose.yml`). Presigned URLs stay private (no public bucket ACL);
  CORS only allows listed origins on GET/HEAD. Verified with
  `scripts/probe-minio-cors.ts`: OPTIONS **204** + `Access-Control-Allow-Origin`,
  Range GET **206** + `Content-Range` + `Accept-Ranges: bytes`.
  API verifier: `scripts/verify-proofing-p0a.ts` (P0a+P0b API gates).
  **Browser acceptance (2026-10-23):** multipage PDF on `localhost:5173`, MinIO
  CORS + Range from the browser, pin/box on PDF pages, zoom/resize marker
  alignment, image proof regression, comment attach still rejected.

- 2026-10-23 — **Proofing P0a annotation write rate limit** matches the
  established API write policy: **30 requests/minute per route**, keyed by
  client IP (`@fastify/rate-limit`, `global: false`). Applies to
  `POST/PATCH/DELETE …/annotations` only. Task Files upload
  initiate/complete stay on `attachments.routes.ts` at 30/min (separate
  route buckets, unchanged). P0a initially used 60/min (same numeric tier as
  notification mark-read writes); corrected for consistency with discussions,
  comments, tasks, and attachments.

- 2026-10-08 — **Discussion Slice F2 CLOSED** (attachment preview & UX).
  Completes Slice F and the Discussion attachment scope. Reuses the F1
  storage, API, validation and permissions unchanged; A–F1 behavior
  unchanged.

  1. **Lightbox:** images open in a portal dialog (`role="dialog"`,
     `aria-modal`) at the clicked image, showing filename, size and
     "n of N" across the message's images (PDFs excluded). A single image
     shows no counter and no previous/next. Backdrop/stage click closes;
     clicking the image does not. Body scroll is locked while open.
  2. **Keyboard/accessibility:** focus starts on Close and Tab is trapped
     inside the dialog. Escape closes (propagation stopped so parent
     panels stay open) and focus returns synchronously to the
     last-viewed thumbnail (no `requestAnimationFrame`, which does not
     fire in background tabs). ArrowLeft/ArrowRight move, Home/End jump;
     no wrap-around. Unavailable controls use `aria-disabled`. An
     `aria-live` region announces "<filename>, image n of N". Narrow
     widths show Download as icon-only; prev/next are 44px targets.
  3. **Original-filename download:** optional
     `?disposition=attachment|inline` on the Discussion download endpoint
     (default inline; any other value or extra param → 400
     `VALIDATION_ERROR`). `attachment` signs
     `response-content-disposition` into the presigned GET as
     `attachment; filename="<ascii fallback>"; filename*=UTF-8''<encoded>`
     (`lib/content-disposition.ts`); altering or removing it → 403 from
     storage. Inline/default URLs carry no override, so PDF open-in-tab is
     unchanged from F1. `TaskAttachment` downloads unchanged. Downloads
     are triggered in-page without navigating. OpenAPI v0.9.0.
  4. **Drag-and-drop:** drop zones on the Composer and the author edit
     form (visible overlay; reacts only to file drags, not text). Dropped
     files go through the same F1 add path, so type, 25 MiB and
     10-per-message validation are unchanged. A page-level guard prevents
     the browser from navigating to files dropped outside a zone.
     Archived/trashed topics have no drop zone.
  5. **Expired-link refresh:** preview URLs are treated as stale 5s
     before `expiresAt`. A stale or missing URL, or an image load error,
     triggers one refetch of the batched URL query; if the refetch settles
     without a usable URL the lightbox shows "Preview unavailable" with
     Retry (Retry moves focus to Close before re-requesting).
     Thumbnails refresh on load error the same way. Download always
     requests a fresh URL.
  6. **Side effects:** no new realtime/SSE events, no new Redis event
     types, no notification changes, no new audit actions. Downloads and
     URL reads write nothing.
  7. **Scope:** F2 completes the Discussion attachment scope. Abandoned
     upload cleanup stays deferred to job-service (F1 decision 11);
     Proofing/pdf.js remains P0.

  **Ship surface:** `lib/content-disposition.ts`, `presignGet`
  `downloadFilename` option, `attachmentDownloadQuerySchema`, OpenAPI
  v0.9.0; web `AttachmentLightbox`, drop zones in `Composer` /
  `MessageItem`, window drop guard in `DiscussionPage`,
  `attachmentHelpers` additions + tests; `verify-discussion-slice-f2.ts`.

- 2026-10-01 — **Discussion Slice F1 CLOSED** (message attachments:
  storage, API, linking, delete, basic previews). Slice F ships as
  F1 → F2 with a verification gate; F2 is not started. A–E2 behavior
  unchanged except the edit contract note below.

  1. **Model:** separate `discussion_message_attachments` table;
     `TaskAttachment` is not generalized. Nullable `message_id` (null =
     draft). Composite FKs keep a row in its discussion/project/org and
     its message's discussion/org; message delete cascades. Indexes on
     `(org_id, message_id)` and `(org_id, discussion_id,
     uploaded_by_user_id)`.
  2. **Types and size:** PNG, JPEG, WebP, GIF and PDF only, 25 MiB max,
     checked on initiate (declared) and on complete (storage HEAD size +
     magic-byte sniff of the first 512 bytes). Client MIME is never
     trusted alone. Reuses `ATTACHMENT_UPLOAD_INCOMPLETE` /
     `ATTACHMENT_TYPE_MISMATCH`; new `DISCUSSION_ATTACHMENT_INVALID`.
  3. **Limit:** at most 10 attachments per message
     (`DISCUSSION_ATTACHMENT_LIMIT`), enforced under a `FOR UPDATE` lock on
     the message row.
  4. **Attachment-only messages:** allowed for top-level messages and
     replies. Removing the last file from a message with no text is
     `DISCUSSION_MESSAGE_EMPTY` (409), on both file delete and edit.
     **Contract note:** an edit with empty text and no files is now 409
     `DISCUSSION_MESSAGE_EMPTY` (was 400).
  5. **Upload:** direct presigned PUT to private storage (15 min, signed
     `Content-Type` + `Content-Length`); files never pass through Node.
     Reads use short-lived presigned GETs (5 min) via a batched URL
     endpoint (≤50 ids) or a single download endpoint. No public bucket,
     no `r2.dev` URLs.
  6. **Keys:** built server-side only —
     `orgs/{org}/projects/{project}/discussions/{discussion}/attachments/{id}/{sanitized name}`.
     No response (upload-init, metadata, URLs payload) ever returns the
     storage key.
  7. **Drafts and linking:** `complete` creates a draft owned by the
     uploader. Only the uploader can link it, only to a message in the
     same discussion, and only while unlinked — enforced by one scoped
     `updateMany` with a count check inside the message transaction; any
     mismatch is `DISCUSSION_ATTACHMENT_NOT_FOUND` with no partial link.
     Authors may add/remove files when editing; moderators may edit text
     but not files. Delete: uploader (author), or admin/manager moderator;
     Clients only their own files.
  8. **Access:** private topics follow Slice D (non-participant 404,
     including URL/download). Cross-org 403; cross-project 404.
     Archived/trashed topics keep files readable; every write is 409.
     Existing Client write permissions unchanged.
  9. **Delete order:** DB first (in the transaction, with audit), then
     best-effort storage delete; failures are logged with ids only and
     never fail the request. Parent delete removes reply attachment rows
     and objects; audit records `deletedAttachmentCount`.
  10. **Side effects:** no new realtime/SSE events, no new Redis event
      types, no notification changes. Audit actions
      `discussion_attachment.created` / `.deleted` only. No Proofing
      fields.
  11. **Deferred cleanup:** abandoned drafts and objects left by rejected
      `complete` calls (size/content mismatch) are not cleaned up in F1;
      owned by a later job-service cleanup job.
  12. **F1/F2 split:** F1 = storage, API, link, delete, basic previews
      (thumbnails use the original images; PDFs open in a new tab). F2
      owns lightbox, drag-and-drop, and download polish, including the
      optional original-filename `disposition` on presigned GETs.

  **Ship surface:** migration `20261001120000_discussion_slice_f1`, four
  error codes, two audit actions, discussions module
  (`discussions.attachments*.ts`) + OpenAPI v0.8.0, web
  `features/discussion` (`MessageAttachments`, `attachmentHelpers` +
  test), `verify-discussion-slice-f1.ts`.

- 2026-09-30 — **Discussion Slice E2 CLOSED** (reactions). Completes
  Slice E. A–D and E1 behavior unchanged. No new SSE event, no change to
  message edit/delete SSE, no new notification type.

  1. **Types:** six fixed types — `thumbs_up`, `heart`, `laugh`,
     `celebrate`, `eyes`, `check` — stored as the Postgres enum
     `DiscussionReactionType`, never as Unicode. The emoji glyph is a web
     display constant; accessible names go through `t()`. Unknown or
     Unicode types are `VALIDATION_ERROR` (400).
  2. **Model:** `discussion_message_reactions`, one row per
     user/message/type, unique `(message_id, user_id, type)`. Indexes on
     `(org_id, message_id)` and `(org_id, user_id)`. Composite FK
     `(message_id, discussion_id, org_id)` → `discussion_messages` keeps a
     reaction in its message's discussion and org.
  3. **API:** `PUT` and `DELETE .../messages/:messageId/reactions/:type`,
     no body. Both are idempotent: a repeat PUT does not duplicate, and
     DELETE of a missing reaction is 200. Both return
     `{ messageId, reactions: [{ type, count, reactedByMe }] }` in fixed
     type order, omitting zero counts. `reactedByMe` is per caller; no
     reactor names are returned. Message, reply, and edit responses carry
     the same `reactions` array (2 queries per page). Shares the existing
     30/min write rate limit.
  4. **Access:** anyone who can read and write in the Discussion may react,
     including Clients. Private topics follow Slice D (a hidden topic is
     404). Cross-org is 403. A forged or other-topic message is
     `DISCUSSION_MESSAGE_NOT_FOUND` (404).
  5. **Archived/trashed:** read-only. Reactions stay visible, but both add
     and remove are 409 (`DISCUSSION_ARCHIVED` / `DISCUSSION_TRASHED`).
     The UI disables chips and hides the picker.
  6. **Side effects:** no reaction notifications and no reaction
     SSE/realtime or Redis events. Reactions do not change
     `Discussion.updatedAt` or message `updatedAt`/`editedAt`.
  7. **Audit:** `discussion_message.reaction_added` / `.reaction_removed`
     are written in the same transaction only when a row was actually
     inserted or deleted. Metadata: `discussionId`, `messageId`, `type`,
     plus `parentMessageId` on replies.
  8. **Delete:** deleting a parent cascades to its replies and to all their
     reactions via the DB FKs.
  9. **UI:** reaction chips (`aria-pressed`, count in the accessible name)
     plus an Add reaction picker (`role="toolbar"`, roving focus with
     Arrow/Home/End, Escape and click-outside dismiss). **Tab closes the
     picker and returns focus to the trigger.** Optimistic update with
     rollback; clicks on the same message are serialized (mutation scope)
     so the last click wins. The Discussion layout is otherwise
     unchanged.

  **Verification note:** Enter/Space activation of picker options was not
  directly observed. The options are native `<button>` elements, and the
  browser tool could not dispatch the activation event. Mouse activation
  and all other keyboard behavior were verified.

  **Ship surface:** migration `20260930150000_discussion_slice_e2`, two
  audit actions, discussions module + OpenAPI v0.7.0, web
  `features/discussion` (`MessageReactions`, `reactionHelpers` + test),
  `verify-discussion-slice-e2.ts`.

- 2026-09-30 — **Discussion Slice E1 CLOSED** (threading). Slice E ships as
  E1 Threading → E2 Reactions with a verification gate between them; E2 is
  not started. A/B/C/D behavior unchanged. No new SSE event, no edit/delete
  SSE, no new notification type.

  1. **Model:** nullable `parent_message_id` on `discussion_messages`, one
     level only. Composite FK `(parent_message_id, discussion_id, org_id)` →
     `(id, discussion_id, org_id)` keeps a reply in its parent's discussion
     and org. A reply to a reply is `DISCUSSION_REPLY_NESTING` (400). A
     parent that vanishes mid-post is `DISCUSSION_MESSAGE_NOT_FOUND` (404).
  2. **API:** `GET .../messages` returns top-level messages only, each with
     `replyCount`. Replies live under
     `GET|POST .../messages/:messageId/replies`: same cursor format and
     newest-page-first ordering as messages, page size 20. Reply edit/delete
     reuse the existing message PATCH/DELETE. Topic gates (private,
     archived, trashed) match posting. Reply POST shares the existing
     30/min write rate limit.
  3. **Counts and bumps:** a reply is a new message. It bumps
     `discussions.updated_at`, counts in `messageCount`, and auto-subscribes
     its author (existing C2 behavior).
  4. **Notifications:** replies use the existing C1/C2 `R` = mentions ∪
     subscribers path, including the Slice D private rules. No
     reply-specific notification type. Bell and email links stay
     topic-level; message/thread deep-link deferred.
  5. **Realtime:** the existing `discussion_message_added` gains an optional
     `parentMessageId` on replies (event contract + OpenAPI v0.6.0). The
     client refreshes the open thread from it.
  6. **Delete:** deleting a parent hard-deletes its replies (DB cascade),
     after a UI confirmation that shows the reply count. The audit row
     records `deletedReplyCount`. Deleting a reply has no confirmation; its
     audit row records `parentMessageId`.
  7. **UI:** threads start collapsed and load on expand. Reply-to-reply
     posts to the same root thread with no automatic @mention.
     `DiscussionPage` is split into `MessageItem`, `ThreadPanel`, and
     `Composer` with no unrelated refactor. The feed auto-scrolls only when
     the newest top-level message changes; refetches, replies, edits, and
     "Load older" do not move the reader.

  **Ship surface:** migration `20260930120000_discussion_slice_e1`,
  `DISCUSSION_REPLY_NESTING`, discussions module + OpenAPI v0.6.0,
  event-contract `parentMessageId`, web `features/discussion`
  (`MessageItem`, `ThreadPanel`, `Composer`, `queryKeys`),
  `verify-discussion-slice-e1.ts`, local fixture
  `seed-discussion-e1-browser.ts`.

- 2026-09-29 — **Discussion Slice D CLOSED** (private visibility). A/B/C
  behavior unchanged. No new SSE event, no edit/delete SSE, no notification
  preferences, outbox, or new notification types.

  1. **Access:** a private topic is explicit participants plus the normal
     project gate. Admin/Manager may read and moderate without being
     participants. Member/Client must be participants. A hidden private
     topic is `DISCUSSION_NOT_FOUND` (404). Cross-org org-context stays
     403. Platform support access does not grant private Discussion
     access; routes stay on `requireOrgContext`. Clients may create
     private topics. Public remains the default; existing topics stay
     public. `updatedAt` still moves only on new messages. The private
     filter is applied in SQL before cursor pagination.
  2. **Participants:** max 50 including the creator. The creator is always
     included and cannot be removed (`DISCUSSION_PARTICIPANT_REQUIRED`
     409). Only the creator or Admin/Manager may change the set. A
     participant must be active, non-deleted, and project-visible
     (`DISCUSSION_PARTICIPANT_INVALID` 400). Over 50 is
     `DISCUSSION_PARTICIPANT_LIMIT` 400. Changing participants on a public
     topic is `DISCUSSION_NOT_PRIVATE` 409. Rows stay after membership
     loss, trash, or a return to public. `participantCount` counts only
     active, non-deleted, currently project-visible participants.
  3. **Mentions:** private candidates and server checks require participant
     status. A mention does not grant access. A non-participant mention is
     `DISCUSSION_MENTION_INVALID` 400.
  4. **Page sync:** keep the event name `discussion_message_added`. Public
     topics publish one org-wide event with no `recipientUserId`. Private
     topics publish one personal event per distinct reader: eligible
     participants ∪ active Admin/Manager viewers, each with
     `recipientUserId`. Duplicate readers are not published twice. Page
     sync creates no Notification row and no email.
  5. **Notifications stay C2 `R` = mentions ∪ subscribers**, separate from
     the page-sync set. On a private topic a mentioned user must be an
     eligible participant; a subscriber must still be able to read it
     (participant or org Admin/Manager) and pass the C3 filters. The author
     is excluded. Mention wins. Only `R` gets a Notification, email, and
     `discussion_notify`. An Admin/Manager with no `project_members` row
     is omitted from `R`, GET subscribers, and `subscriberCount`, and still
     receives page sync. Their own subscribed flag stays true if the DB
     row exists. `subscriberCount` remains `subscribers.length` on the
     client.

- 2026-09-26 — **Discussion Slice B implemented** (categories + title edit +
  archive/trash). Locked from design plan recommended defaults:

  1. **Categories:** project-scoped `DiscussionCategory`; optional single
     `categoryId` FK; uncategorized allowed; admin|manager CRUD; writers may
     assign; delete clears `categoryId` in-app then removes the category
     (composite FK `(category_id, org_id)` cannot rely on DB `ON DELETE SET
     NULL` alone because `org_id` is NOT NULL).
  2. **Lifecycle:** exclusive Active | Archived | Trashed; restore → Active;
     trash clears `archivedAt`. Archived = readable, no posts; trashed hidden
     from member/client (404); admin|manager list via `?lifecycle=trashed`.
  3. **Title edit:** creator OR admin|manager; max 200; **must not** bump
     `updatedAt`. Category assign allowed when Active or Archived.
  4. **Schema:** removed Discussion Prisma `@updatedAt`; application bumps
     `updatedAt` only on message create (Slice A semantic preserved).
  5. **Realtime:** no new events in B; message edit/delete SSE still deferred
     as “Discussion live sync”.
  6. **Shipped as one B** (not B1/B2 split).
  7. **Verification fix (2026-09-26):** posting/editing on trashed topics
     now returns `DISCUSSION_TRASHED` (409), not `DISCUSSION_NOT_FOUND`
     (dead code path after `allowTrashed: false`).

  **Ship surface:** migration `20260926140000_discussion_slice_b`,
  `discussion_categories` + Discussion `category_id`/`archived_at`/
  `deleted_at`, category + PATCH + archive/unarchive/trash/restore routes,
  OpenAPI `discussions.yaml` v0.2, FE lifecycle tabs + category UI.
  **Verification:** `verify-discussion-slice-b-full.ts` (71), smoke B (12),
  Slice A runtime (20), vitest discussions+comments (42), SSE create-only.

- 2026-09-26 — **Discussion Slice A closed** (verification + two reconciliations):

  1. **Cross-org status codes (no Discussion change):** Hitting another org’s
     path/header is rejected by global `requireOrgContext` with **403**
     (`ORG_ACCESS_DENIED` / `ORG_ID_MISMATCH`) — same as comments isolation
     (“Org A using Org B path/header → 403”). Slice A’s **404 not-found**
     rule applies to *invisible resources inside an org the caller belongs
     to* (project membership miss → `PROJECT_NOT_FOUND`; forged discussion/
     message id under own org → `DISCUSSION_*_NOT_FOUND`). Cross-tenant
     membership denial is intentionally 403 at the auth guard, not 404.

  2. **~5s message POST:** Measured 5× Discussion message creates at
     **avg ~4689ms** (min 3228 / max 5118). Cause: shared node-redis client
     between publishers (`XADD`) and `createDueDateNotificationConsumer`
     (`xReadGroup` **BLOCK:5000**) in `app.ts` — commands serialize, so
     every event publish waited on the blocking read. Smallest fix:
     `redis.duplicate()` dedicated consumer connection. After fix: **avg
     ~140ms** (min 93 / max 237). Not a Discussion module design change.

- 2026-09-26 — **Discussion Slice C1 + C2 CLOSED** (mentions + subscribers
  notify path). Project-level locks recorded here; C3 not started.

  **C1 (mentions):**
  1. Create-time only: client sends explicit `mentionUserIds` (UUID array,
     max 20, server dedupe). No body parsing / @-token extraction.
  2. Author self-excluded; forged / non-visible users →
     `DISCUSSION_MENTION_INVALID` (400). Edit/delete do **not** emit
     mention notifications (edit-mention notify deferred).
  3. In-app `NotificationType.mention` + Redis `discussion_notify` with
     `recipientUserId` + `reason=mention`. Message write TX first, then
     per-recipient notification (same pattern as `task_assigned`).
  4. Go notification-service email subject/body “mentioned you”; personal
     SSE filter by `recipientUserId` (existing ticket/EventSource path).

  **C2 (subscribers + union):**
  1. Table `discussion_subscribers` (org/project/discussion/user, unique
     discussion+user). Creator auto-subscribe on topic create; any poster
     auto-subscribe on message create (idempotent).
  2. Subscribe / unsubscribe / list endpoints; archived → subscribe blocked
     (unsubscribe still allowed); trash/restore retain subscriber rows.
  3. Fan-out recipient set `R = M ∪ S`; if user is in both, **mention wins**
     (one notification row; type `mention` not `discussion_message`).
  4. New `NotificationType.discussion_message` + payload `reason=
     subscription|mention`; Go email branch “posted in” for subscription.
  5. FE: Subscribe control on Discussion page + bell copy for both types.
  6. Explicitly **out of C1/C2:** C3, edit-mention notifications, edit/
     delete SSE, prefs/digests, `notification_deliveries`.

  **Verification hygiene:** C1/C2 runtime scripts assert notifications by
  `payload.messageId` for the message created in that run — not cumulative
  historical mention counts.

- 2026-09-26 — **Discussion Slice C3 CLOSED** (C3-A UX + C3-B hardening).
  Completes Discussion notification/subscriber scope. No outbox,
  `notification_deliveries`, prefs, digests, or new SSE event types.

  **C3-A (UX / visibility):**
  1. Subscriber list + `subscriberCount` = **active + project-visible**
     users only (same rule as fan-out). Historical `discussion_subscribers`
     rows are retained when membership/disable changes — not deleted.
  2. Subscribe control: `Subscribe` / `Subscribed` with `aria-pressed` and
     accessible unsubscribe description; Escape + outside-click dismiss for
     subscriber panel; mention helpers keep payload IDs in sync with `@Name`
     tokens in the body.
  3. Bell: clearer unavailable-topic copy for inaccessible/trashed deep
     links (no redesign).

  **C3-B (hardening):**
  1. Controlled fan-out measurement (fixture R=1/5/20, ≥10 samples, p95
     target 300ms). **R=20 mentions stayed under target** (confirm run
     p95≈288ms) → **no** batch Notification inserts and **no** parallel
     Redis XADD; keep message TX → commit → sequential notify/event path.
  2. Transient local SMTP daily-limit exhaustion during heavy fan-out
     measurement is expected (`pm.notification.smtp.sent:YYYY-MM-DD`);
     reset that Redis key for Mailpit regression — not a Discussion design
     change (existing SMTP soft-limit decision stands).
  3. Tablet mention popover: keep form-bounded `left-4 right-4 max-w-72`
     (drop `sm:right-auto sm:w-72`) so the listbox does not overflow the
     viewport when the composer sits in a narrow right pane.

  **Still deferred (not C3):** message edit/delete SSE; mention notify on
  edit; prefs/digests/`notification_deliveries`/outbox; Tiptap usernames;
  private/threading/reactions/attachments; Discussion×Proofing; Desktop
  Notification API.

- 2026-09-25 — **Discussion Slice A implemented** (core topics + plain-text
  messages). Locked clarifications from design checkpoint:

  1. **Realtime:** create-only `discussion_message_added` (Node → Redis →
     realtime-service allow-list → SSE). Edit/delete SSE explicitly deferred
     as **“Discussion live sync — message edit/delete SSE”** (not Slice C).
  2. **`discussions.updated_at` = last new message only.** Touched in the
     same DB transaction on message **create**; edit/delete must not bump it.
  3. **Messages:** newest page first (`ORDER BY created_at DESC, id DESC`);
     API reverses each page to chronological for the client; Load more =
     older. Composer at bottom.
  4. **Cursors:** opaque `base64url(isoTimestamp|uuid)` for topics
     (`updated_at DESC, id DESC`) and messages; never timestamp-alone.
  5. **Topic title edit** deferred to **Slice B** (topic lifecycle with
     archive/trash). No topic edit/delete in A.
  6. **Clients** may create topics, view, post, and manage **own** messages;
     admin|manager moderate others. Same project-visibility guard as comments
     (member/client need `project_members`; miss → `PROJECT_NOT_FOUND`).
  7. **`messageCount`** via Prisma `findMany` + `_count: { messages: true }`
     on the page query (single round-trip; no per-topic count loop).

  **Ship surface:** `apps/api/src/modules/discussions/*`, OpenAPI
  `discussions.yaml`, migration `20260925190000_discussion_slice_a`,
  event-contract + realtime allow-list, web `features/discussion` replacing
  Coming soon (`/discussion` + `/discussion/:discussionId`).

- 2026-09-25 — Discussion + Proofing scoping (audit + shippable slices; design
  only — no Discussion/Proofing feature code this pass):

  **Audit (locked facts):**
  1. **Proofing/annotation UI was never built.** `ProofAnnotation` +
     `TaskAttachment.approvalStatus` exist in Prisma and seed has one sample
     pin; Attachments module is upload/download/delete only. Zero API routes
     under `apps/api/src` for annotations or approve/reject. Web opens files
     via `window.open(downloadUrl)` — no pin overlay, no PDF markup, no
     approval UI. STATUS “Proofing/annotation tool” remains unchecked for a
     reason.
  2. **Notifications today = email (Go notification-service SMTP + daily
     limiter) + in-app (DB rows, bell, SSE ticket/EventSource).** No browser
     `Notification` API, service worker, or `PushManager` in `apps/web`.
  3. **Task comments are plain text** (`<textarea>` + `whitespace-pre-wrap`),
     not Tiptap (Tiptap is task description only). Paste-to-attach via
     `clipboardImageFiles`; author edit/delete + admin/manager moderate;
     clients may comment. Discussion tab is `ComingSoonPage`; Prisma
     `Discussion` / `DiscussionMessage` stubs (title + flat body) have no
     API module and no categories/threading/mentions/subscribers/private/
     archive/reactions/files.

  **Shippable slices (do not treat as one monolith):**
  - **P0** — Proofing/annotation **standalone** MVP (API CRUD + image/PDF
    viewer + approval; closes Section 4 #7). **6–9 days.** Not a Discussion
    add-on.
  - **A** — Discussion core (topics + plain-text messages, replace Coming
    soon). **4–6 days.** *(Implemented 2026-09-25 — see Slice A entry above.)*
  - **B** — Categories + archive/trash (+ topic title edit). **2–3 days.**
  - **C** — Mentions + subscribers + email/in-app notif (no desktop push).
    **3–5 days.**
  - **D** — Private visibility / ACL. **2–4 days.** *(Implemented and
    CLOSED 2026-09-29 — see Slice D entry above.)*
  - **E** — Threading + emoji reactions. **2–4 days.**
  - **F** — Message attachments + previews. **2–3 days.**
  - **G** — Discussion × Proofing glue. **2–3 days after P0 + F.** Hard
    dependency on P0.
  - **H** — Desktop Notification API (foreground first). **2–3 days** after
    C; full Web Push later if needed.

  **Locked sequence:** A → B → C; P0 before any G (parallel with Discussion
  after A is fine); E/F/D after A (D after C preferred); H after C. Do not
  start G or claim “proofing in Discussion” until P0 is STATUS-checked.
  Order-of-magnitude all-in ~25–40 solo days. Slice A schema/API/UI detail
  lock + implement is a **separate session** — not started here.
- 2026-09-25 — Activities deep-link into task modal: click an Activities
  row merges `?task=&focusTab=&focusId=` onto the **current** project URL
  (Overview/Board/Table/Gantt/etc.) via `TaskDetailHost` in
  `ProjectLayout` — not a hard navigate to Board. Close / Escape /
  backdrop clear those params only; pathname stays put so the
  originating page is restored. `focusTab` is `comments` for
  `comment.created`/`comment.updated` (focusId = `metadata.commentId`)
  and `history` for everything else including `comment.deleted`
  (focusId = audit log id). Modal selects the tab, scrolls to
  `data-focus-id`, highlights briefly, then clears focus params with
  `replace`. Notifications: if already under `/projects/:id/...`, merge
  `?task=` onto the current path; otherwise fall back to Board as the
  out-of-project landing page. **Comments and Task History remain
  full-load per task** (no pagination this slice) — they were already
  listed under the 2026-09-24 growth-risk remainder as deferred
  “busy-task” items; per-task volume does not justify paging or an
  `aroundId` context endpoint yet. Revisit if production shows large
  comment/history counts per task.
- 2026-09-25 — Overview Summary + Activities: burnup is **Option B only** —
  forward-looking `project_daily_stats` (nightly job-service upsert +
  idempotent today upsert on Summary GET). No audit/task-field backfill.
  UI shows an honest empty state until ≥2 snapshot days. Time widget is
  **logged-only** (no `estimatedMinutes`). Timesheets are Billable /
  Non-billable only (no Void/None); My vs All (clients get My only).
  Charts use `recharts`. Activities are cursor-paginated project audit
  joins (`task_id` → project tasks); membership/settings edits not audited
  yet. Overview sub-tabs: Summary | Activities | People.
- 2026-09-24 — Tasks/Board/Table/Gantt scale design (growth-risk follow-through):
  **Problem:** `GET .../board` and `GET .../gantt` return the full live task
  set (board optional `taskListId` only). Table reuses `/board` and filters/
  sorts client-side. Column headers use `list.tasks.length` (loaded only).
  Board also aggregates comments + logged time for **every** project task on
  each fetch. Move is `POST .../move` `{ stageId, index }` with
  `FOR UPDATE` + compact rewrite on the full `(taskListId, stageId)` sibling
  set. Pain is real around ~500–1,500 tasks (payload + first paint + DnD);
  clear problem by ~2,000+, especially fat Done columns. Render/DnD usually
  hurts before Postgres.

  **Locked approach (implement in phases; do not ship Board load-more without
  the move contract):**
  1. **Table (Slice A, first):** `GET .../tasks` offset/limit +
     `page: { limit, offset, total }` (default 50, max 100), server-side
     filters (taskListId, stageId/status, assignee incl. unassigned,
     priority, due overdue/hasDate/none) + sort (title|dueDate|priority|
     position). Filter/sort change resets to page 1. Aggregates only for
     returned task IDs. Table stops riding full `/board`.
  2. **Board + DnD (Slices B+C, together):** per-column prefix load
     (`limitPerColumn` default **50**, max **100**), `taskCount` + `hasMore`
     on each column, load-more appends by `position ASC` (prefix invariant —
     never a middle window). Move body becomes
     `{ stageId, afterTaskId?, beforeTaskId?, place?: "end" }` (replaces raw
     `index`); server still locks full sibling set and compact-rewrites.
     Drop below last loaded while `hasMore` must not pretend
     `index === loaded.length` is column end — use anchors or `place:"end"`.
  3. **All-lists DnD:** single-`taskListId` is the **canonical DnD board**.
     **"All lists" is read-oriented — no card DnD.** Reason: `place:"end"`-only
     drag looks like normal reorder but always snaps to end, which is more
     confusing than disabling drag. Position scope remains
     `(taskListId, stageId)`; mixed All-lists columns already disagree with
     that scope under index-based move.
  4. **Gantt (Slice E, independent):** no pagination (partial timeline is
     wrong). Hard cap **1,000** tasks ordered by `startDate` (then stable
     tie-break), response `{ truncated, total, returned, messageCode:
     "GANTT_TRUNCATED" }` + UI copy; deps only when both ends are in the
     returned set. Optional filters (taskListId / date range / hide
     completed) to shrink without paging.
  5. **Aggregates:** comment counts and logged-seconds must be computed only
     for **loaded** tasks (table page / board column window), never the full
     project, in the same pass as pagination — otherwise pagination does not
     fix the underlying cost.

  **Phasing:** A → B+C as one unit → E anytime. Do not ship Board load-more
  without the anchor/`place:"end"` move contract.

  **Standing growth-risk (remainder):** notifications (limit≠pages), project
  time entries, busy-task comments, project members / attachments / history.
  Global search already planned with per-type caps. Assignee pickers
  currently call members with `limit=100` (API max).

- 2026-09-24 — Org members/invites pagination (first real list paging):
  offset/limit + `page: { limit, offset, total }` (default limit 50, max 100);
  server-side `q` (members: name|email; invites: email-only v1); invites
  `status` filter server-side; `GET .../members/export?q=` returns full
  filtered CSV (safety cap 10k, never page-scoped). Prev/Next UI only.
  **Follow-up logged 2026-09-24:** Tasks/Board/Table/Gantt scale design
  (see entry above) — Table Slice A next.
- 2026-09-24 — Section 3e slice 1 (team_members_csv import API only):
  endpoints `POST .../imports/upload-url`, `.../parse`, `.../preview`,
  `.../confirm`, `GET .../imports/:batchId` (admin|manager). Presigned R2/MinIO
  upload; `csv-parse` for UTF-8 CSV. Cap **2,000 data rows** → explicit
  `IMPORT_TOO_MANY_ROWS` (never truncate). Confirm sets `summary.phase=
  "confirmed"` + `processingNote` but keeps top-level `status=pending` (no
  enqueue, no invites, no `import_batch_rows` — intentional pause for slice 2).
  Preview statuses `valid|skipped|failed` are ephemeral (not row table writes).
- 2026-09-24 — Team page secondary tabs: **Members** (default) | **Invites** |
  **Invite** (not “Create Team”). Members: name/email search + admin|manager
  CSV export of the current (org-scoped, search-filtered) list. Avatar-first
  member rows via shared `UserAvatar`.
- 2026-09-24 — Org member deactivate/reactivate: `org_members.disabled_at`
  (org-scoped). Auth loads only active memberships; stale JWT org claims are
  ignored when that membership is inactive so multi-org users keep other
  orgs. `PATCH /orgs/:orgId/members/:userId` `{ disabled }` for admin|manager;
  last-active-admin / self / manager-cannot-disable-admin guards; audit
  `org_member.disabled` / `org_member.reactivated`. Team page Actions column.
- 2026-09-23 — Completion column (`isDoneColumn`) singularity: only one stage per project may be the completion column. Create/PATCH with `isDoneColumn: true` runs in a transaction that clears the flag on every other stage in that project, then sets the target. Postgres partial unique index `stages_one_done_column_per_project` (`UNIQUE (project_id) WHERE is_done_column`) is the hard race guard. Seeded "Done" correctly loses the flag when another column is marked. Admin/manager UI: checkbox **Completion column** on create and edit (copy: tasks here count as done / not overdue; only one per project). Badge **Done** on the column header when set. Overdue-exclusion depends on this flag staying singular.
- 2026-09-23 — Board column body scroll: prior `max-h-[calc(100vh-14rem)]` was taller than the real board chrome (top bar + project tabs + task view switcher), so tall columns grew the page and scrolled in `ProjectLayout`/`main` instead of inside the column. Fix: height chain `h-full min-h-0 overflow-hidden` from ProjectLayout → TasksLayout → BoardPage → board row; column section `h-full min-h-0`; task list `flex-1 min-h-0 overflow-y-auto` (no viewport calc).
- 2026-09-23 — Stage delete + soft-deleted tasks: emptiness is project-wide live-task count (`deletedAt IS NULL`) across all Task Lists. Soft-deleted rows still hold `stage_id` / `task_list_id` FKs — delete previously threw Prisma FK → `INTERNAL_ERROR` / generic UI. Fix: reassign soft-deleted tasks to another stage/task-list in the same transaction, then delete. `STAGE_NOT_EMPTY` remains for live tasks (copy clarifies cross–task-list occupancy).
- 2026-09-23 — Table Overdue filter excludes completed work: past `dueDate` alone is not enough — also require `completedAt == null` and stage `isDoneColumn === false` (aligned with job-service `completed_at IS NULL` due-date scan).
- 2026-09-23 — Stage/column rename discoverability: inline title-click rename was already in the original column-management UI (project-wide `PATCH /stages`); the kebab previously only exposed Delete, so users reported “no rename.” Fixed by adding a **Rename** kebab item (same `setEditing` path) plus `listActions.renameHint`. Rename is available on All and on `?list=`-filtered boards; the mutation is always project-wide, not list-scoped. Empty-column drops resolve `col:` sortable ids (not only `list:`) so a card can land on a freshly created column without reload.
- 2026-09-23 — Access JWT silent refresh: `apiRequest` on 401/`AUTH_UNAUTHORIZED` (non-auth paths) runs a **single-flight** `POST /auth/refresh` using the sessionStorage refresh token, updates in-memory access token + rotated refresh token, and **retries the original request once**. Concurrent 401s share one refresh (server rotates/revokes refresh tokens). Refresh failure clears the local session so `ProtectedRoute` sends the user to login. Fixes idle tabs that previously showed "You need to sign in" until a full reload (reload was the only place that refreshed).
- 2026-09-23 — Real Task List containers (ProofHub-style): Kanban columns renamed **Stage** (`stages` / `stageId` / `/stages` / `STAGE_*`). New **TaskList** table is a required one-list-per-task container; existing tasks backfilled into per-project **General**. Position scoped to `(taskListId, stageId)`. Delete rejects non-empty and last-remaining (`TASK_LIST_*`). UI: Task-tab left rail with `?list=` filter on Board/Table; create defaults to selected list or first list; Gantt stays project-wide this pass. New projects seed To do / In progress / Done stages plus General.
- 2026-09-23 — App shell navigation IA (ProofHub-style): sidebar is **Home | Projects | Everything (submenu) | Reports**. Top-bar **project switcher removed** (org switcher + search + bell + account stay). Project entry is via `/projects` list (search + create for admin|manager). Inside a project, secondary tabs: Overview | Discussion | Task | Gantt | Files | Reports | Time | Calendar. Task Board/Table live at `/projects/:id/tasks/board` and `/projects/:id/tasks/table` (not `?view=`). Legacy `/projects/:id/board` and `/table` redirect to the new paths (query string preserved). Wired now: Projects list/create, Task Board/Table, Gantt. Everything else in those tabs / Everything / global Reports is Coming soon. Project Time thin-wire, Overview/Discussion/Calendar features, project Files browser, Section 5 reports, and Everything aggregations remain follow-ups. Supersedes the 2026-09-14 “top-bar project switcher + sidebar project list” shell detail for project selection.
- 2026-09-23 — Stage (Kanban column) delete: **reject if the stage still has live tasks** (`STAGE_NOT_EMPTY`) and **reject deleting the last remaining stage** (`STAGE_LAST_REMAINING`). No cascade-delete and no auto-move of tasks. Frontend confirm dialog + mapped errors; admin|manager only (same as existing `listWriter` / stages write guard). Routes are `/stages`; column FK on tasks is `stageId`.
- 2026-09-23 — Standing practice for session summaries: claims of "browser-verified" / "live-verified" must state **what was actually loaded and observed** (URL, role/user, what content was seen on screen) versus what was only inferred from compile/tests/build success. This project has had weaker-than-sounding "verified" claims before (Redis manual replay, Kanban drag-and-drop, Gantt blank page) — reinforce the distinction going forward; not a process blocker.
- 2026-09-23 — Gantt / TaskDependency (Section 3 module 8 + Section 4 step 6): CRUD on `task_dependencies` (finish-to-start only). Cycle prevention is DFS reachability on the project graph before insert (`DEPENDENCY_CYCLE`). Same-org+same-project enforced in service (`DEPENDENCY_CROSS_PROJECT`). Bars use existing calendar `startDate`/`dueDate` (duration computed; `endDate` unused). Reschedule reuses `PATCH /tasks/:taskId` — no auto-cascade of dependents. Frontend: `@svar-ui/react-gantt` MIT community only (no PRO auto-schedule). **Client Gantt is fully read-only** (no drag/resize, no dependency create/delete) even though clients may still edit dates on own tasks via the task modal — deliberate surface exception. Dependency writes are member+ only. Post-ship fixes: never set `open: true` on leaf SVAR rows (`data` is null → tree-walker `forEach` crash / blank page); keep Gantt host width above SVAR's 650px compact threshold so the timeline is not collapsed to zero width.
- 2026-09-23 — notification-service SMTP daily soft limit: Redis key `pm.notification.smtp.sent:YYYY-MM-DD` (UTC), `SMTP_DAILY_LIMIT` default 1800. One WARN `smtp_daily_limit_approaching` at 80% (Redis `SET NX` warn key). Hard-stop at limit with ERROR `smtp_daily_limit_reached`, ACK event, `notification_emails_deferred_limit_total`. Digests / next-day queue deferred.
- 2026-09-23 — In-app notifications: Node owns `notifications` rows (insert on `task_assigned` in tasks.service; insert on `due_date_reminder` via API Redis consumer group `api-notifications`). Go notification-service emails `task_assigned` and `due_date_reminder` only (same send path as invite/reset, including the SMTP daily soft limit). Realtime Hub keeps org Redis channels but delivers personal events only to the connection whose ticket `sub` matches `payload.assigneeUserId`. Events enriched with `projectName` (and due-date: `projectId`/`title`/`projectName`).
- 2026-09-22 — Label *creation* (POST `/projects/:projectId/labels`) is admin|manager only — a project-level action, not task ownership. Members and clients get 403 on create even on tasks they can edit. Label *assignment* stays on PATCH `labelIds` (full-replace) and follows normal task mutate rules (clients: own tasks only). Reverses the 2026-09-14 “members may write …/labels” create path; members may still assign existing labels via task PATCH. Inline create-on-the-fly lives in the task modal label picker (no separate settings screen for MVP).
- 2026-09-18 — Tasks support multiple assignees via `task_assignees` (org_id, task_id, user_id, assigned_by_user_id nullable, assigned_at). No primary assignee: `tasks.assignee_user_id` was dropped after backfill. API uses `assigneeUserIds: string[]` (max 25; PATCH replaces the set). Client ownership rules unchanged — assignee never grants mutate. Due-date reminders join `task_assignees` and idempotency is `(task_id, due_date, kind, assignee_user_id)` so each assignee gets their own send.
- 2026-09-18 — Task Files section lists only direct uploads (`task_attachments.comment_id IS NULL`). Attachments linked to a comment appear only on that comment (GET comments), never in GET `.../tasks/:taskId/attachments`. Supersedes the earlier “one shared list” assumption from when `comment_id` was first added. Download/delete by id, comment create/patch link, and audit history are unchanged and still see the full row set where needed.
- 2026-09-18 — Task modal drill-in uses an explicit two-level URL stack: `?task=` is the root opened from any project page (Board/Table/Overview/Gantt/etc. via `TaskDetailHost` in `ProjectLayout`); `?subtask=` is an optional drill from that parent’s Subtasks list. Active panel id is `subtask ?? task`. Close / Escape / backdrop always clear both params (and focus*) without changing pathname — never navigate via `parentTaskId`. Breadcrumb “< [parent title]” clears only `subtask`. Opening always sets `task` and clears `subtask` (fresh single modal even if the card is a subtask). `nestedBlocked` still hides the Subtasks section when the *displayed* task has `parentTaskId` (one-level nesting). Quick-add stays title-only + Enter. Files under Description as thumbnail/icon grid; time log dialog; comment kebab + sticky composer.
- 2026-09-17 — `audit_logs.task_id` is a nullable FK to `tasks.id` with ON DELETE SET NULL. Dropping the FK was over-cautious: production task delete is soft-delete (`deletedAt`), so the task row remains and a normal FK still holds. Nullable stays required for `support_access.org_viewed` (task_id null, never on the task feed). SET NULL keeps history rows if a hypothetical future hard-delete ever lands.
- 2026-09-17 — Task detail is a centered two-pane modal, replacing the earlier right-hand slide-over. The 40rem drawer felt cramped once description, fields, subtasks, comments, files, time, and history all lived in one column. Left pane: title, Tiptap description, Files grid, compact field table (start/due, labels, assignee, logged time, priority), timer/manual form, inline subtask Enter-to-add. Right pane: Comments | Task history tabs. Progress % is not in schema and is deferred. Estimated time is not in schema — the time row shows logged total only. `startDate` was already on `tasks` and GET; PATCH now accepts it as a calendar date like `dueDate`.
- 2026-09-16 — Task history reuses `audit_logs` (not Redis events). Hybrid metadata: old→new for title/assignee/priority/due date/start date/labels/list names; description and comment bodies are not stored (Section 7). `task_id` is nullable (support-access rows); GET history still 404s with the task. Support-access rows stay `task_id` null and never appear on the task feed. No backfill. UI is Comments | Task history tabs in the right pane of the task modal (not a sixth scroll section). FK added 2026-09-17 (see above) — the original “no FK so soft-delete does not wipe rows” assumption was wrong.
- 2026-09-10 — Subtasks limited to one level of nesting (no sub-subtasks), enforced via DB trigger. Matches ProofHub's behavior. Chosen to keep Kanban/table/Gantt views, reporting, and time-tracking rollups simple for MVP. Revisit only if a real user need for deeper nesting emerges.
- 2026-09-10 — Email stored in plaintext (not encrypted), needed for login lookup, uniqueness constraint, and full-text search. Passwords remain hashed via bcrypt. This is an accepted, documented exception to Section 7's field encryption policy, not an oversight — revisit only if this changes.
- 2026-09-10 — realtime-service must use an explicit allow-list of event types permitted to broadcast to SSE clients (never default-forward-everything from `pm.events`). `password_reset_requested` is permanently on the never-broadcast list, since its payload carries a raw reset token. Enforced today only as a documented rule in `@codersmind/event-contract`; actual enforcement code lands when realtime-service is built (Section 3a).
- 2026-09-10 — platform_super_admin support access is a separate GET-only `/api/v1/support/orgs/:orgId` path with a double gate: `requireSupportAccess` (super-admin AND `X-Support-Access: true`). `requireOrgContext` is not a bypass. Every successful support read writes `audit_logs.action = support_access.org_viewed`.
- 2026-09-11 — Redis has the same host-port collision pattern as Postgres did: local Windows/WSL networking meant localhost:6379 wasn't reliably reaching Compose's Redis. Fixed the same way — remapped Compose Redis to host port 6380 (`redis://localhost:6380` for host processes; `redis://redis:6379` unchanged inside the Compose network).
- 2026-09-11 — job-service due-date reminders run every 15 minutes (UTC cron). Kinds are `due_tomorrow`, `due_today`, and `overdue` using each assignee's IANA calendar day against `tasks.due_date` (Postgres DATE). Overdue fires once per assignee. Unassigned tasks (no `task_assignees` rows) are skipped. Idempotency is `due_date_reminder_sends (task_id, due_date, kind, assignee_user_id)`, not `job_runs` alone. `file_cleanup` is a scheduled no-op until orphan rules and retention are confirmed (`file_cleanup_skipped` / `retention_not_confirmed`). `job_runs` and `due_date_reminder_sends` are Go-owned, not Prisma. (Updated 2026-09-18 for multi-assignee — see above.)
- 2026-09-11 — realtime-service auth is a short-lived SSE ticket (`POST /api/v1/realtime/ticket`, `typ=sse`, 2-minute expiry, non-null org membership required). Access JWTs are rejected as tickets. Super-admin with no org membership cannot open an all-tenant firehose. Shared never-broadcast list is `packages/event-contract/never-broadcast.json` (`password_reset_requested`, `invite_created`); allow-list is `task_assigned`, `task_updated`, `comment_added`, `due_date_reminder`; overlap at startup is a hard fail. Frontend must not rely on native EventSource reconnect — re-request a ticket and open a new connection on error (PROJECT.md Section 4 step 9 and `services/realtime-service/README.md`).
- 2026-09-14 — Shared Redis ping/retry logic (8 attempts, 200ms->2s backoff) extracted to `packages/redisutil`, a standalone Go module used by all three Go services (notification, job, realtime). Go's `internal/` packages can't be shared across separate modules, so this follows the same pattern as `packages/event-contract` rather than a repo-root `internal/` package.
- 2026-09-14 — Frontend design system locked for Section 4: Inter (local `@fontsource-variable/inter`), body 14px, six type sizes (display/heading/subtitle/body/label/caption), weights 400/500/600 only. Brand `#185ae8` plus documented hover/active/disabled/tint shades; cool slate neutrals; semantic green/amber/red/teal (not brand blue). White canvas, 1px borders, no heavy shadows.
- 2026-09-14 — Frontend session storage: access JWT stays in memory; refresh token (and non-secret user/org snapshot) persist in `sessionStorage`. That survives a tab refresh without putting a long-lived token in `localStorage`, but anything in JS-accessible storage is XSS-exfiltrable. httpOnly cookies were not built for MVP — revisit in the Section 7 security pass if we want the browser to hold refresh outside JavaScript.
- 2026-09-14 — After invite accept, the user signs in on `/login` (success copy + link on the accept page). `POST /api/v1/invites/accept` stays a public, token-free response (`userId` / `orgId` / `role` only) and does not mint a session. Auto-login would mean that endpoint issues access+refresh like login, which widens an unauthenticated surface; skip it for MVP unless invite drop-off shows the extra sign-in is a real problem.
- 2026-09-14 — notification-service distinguishes malformed/incomplete events (missing email, invalid JSON) from transient delivery failures: malformed events are logged at ERROR (`event_dropped`, with reason) and counted in the Failed metric — never silently at Info — while genuine SMTP failures still retry with backoff. All malformed events are ACKed so they don't retry forever, since retrying can't fix bad data. Root cause of the original 501-loop incident: 9 leftover test payloads from manual realtime-service isolation testing (not a real API code path) sat unACKed in `pm.events`. Confirmed real publishers (password-reset, invite) always include the required fields.
- 2026-09-14 — App shell is top bar + left sidebar (not top-nav-only). Org context for API calls is the `X-Org-Id` header, matching `requireOrgContext` (`path :orgId` then header then JWT `orgId`; body orgId is never used). Selected org is stored in `sessionStorage` (`cm.pm.orgId`) and attached on subsequent `apiRequest`s. Global search in the shell is UI-only (300ms debounce, grouped Tasks/Projects/People dropdown); it does not call `/api/v1/search` until Section 3f. Selected project is stored in `sessionStorage` (`cm.pm.projectId`) and shown in the top-bar switcher and sidebar list. Project-scoped API calls use path `:projectId` (with org via `X-Org-Id` / path `:orgId`); there is no `X-Project-Id` header because the backend does not read one.
- 2026-09-14 — Projects module (Section 3 module 3): org `admin`/`manager` list and view all non-deleted org projects; org `member`/`client` see only projects they have a `project_members` row for. Missing access is `PROJECT_NOT_FOUND` (404), not an existence leak. Authorization uses live org role from `requireOrgContext` plus membership presence — `ProjectMember.role` is a copy of org role at add-time for display and is not the permission source. Create/PATCH/add/remove members are org admin/manager only (no project-level role matrix). Add-member body is `{ userId }` only; the target must already be an org member and their current org role is copied onto `ProjectMember.role`. Body `orgId` is ignored. Project list returns the full set (no cursor pagination), same skip as org list for MVP.
- 2026-09-14 — Project membership role always mirrors the user's org role; no per-project role override for MVP — simpler permission model, revisit only if a real need for project-specific roles emerges.
- 2026-09-16 — Attachments (Section 3 module 6): local object store is MinIO in default Compose (`pm-tool-dev` via `minio-init`); API uses `R2_*` env names so real Cloudflare R2 is an env swap. Presigned PUT binds Content-Type and Content-Length; server mints `attachmentId` and key `orgs/{orgId}/projects/{projectId}/tasks/{taskId}/{attachmentId}/{safeFilename}`. Complete HeadObject + magic-byte sniff (png/jpeg/webp/gif/pdf, max 25 MiB). Client/viewer list+download only. List metadata never includes `r2Key` or a URL. No attachment events in this module. `ObjectStore` exists so tests can fake S3 — not a pluggable storage framework.
- 2026-09-16 — Time tracking (Section 3 module 7): one running timer per org+user via unique index `time_entries_one_running_timer` (`user_id`, `org_id` WHERE `ended_at IS NULL`). Service pre-check plus Prisma P2002 mapped to `TIME_TIMER_ALREADY_RUNNING` (409). Prisma reports that unique as `meta.target = ['user_id','org_id']`, not the index name — mapper accepts either. Client/viewer GET-only; list on a visible task includes everyone's entries. No org-wide time list — project + task lists only. `billable` Boolean default true; no note field. Start/stop use server UTC clock; manual duration is derived (`end <= start` rejected). Writers are admin/manager/member (own entries); admin/manager may delete any on a visible project. No time events in this module.
- 2026-09-16 — Client task permission trail: GET-only (2026-09-14) → create-only, no edit/move/delete even of own (earlier 2026-09-16) → ownership-based mutate. Clients may PATCH title, description, assignee, priority, labels, due date, and start date, and MOVE, but only on tasks they personally created. They may add subtasks only under a parent they own. DELETE remains forbidden even on own tasks (comments/attachments/time others may have added). Anyone else's tasks, and rows with null creator (seed/import), stay fully read-only for clients. Requires `tasks.created_by_user_id` (nullable FK to `users`, ON DELETE SET NULL), set once from the authenticated actor at create, never accepted in create/PATCH body (immutable, cannot be spoofed or transferred). Service `requireTaskMutate` is defense-in-depth; PATCH and move routes allow client then the service checks ownership; DELETE stays member+. 403 when the client can already GET the task; cross-org stays 404. Files-section upload, time write, and POST `/labels` unchanged; comment attachments unchanged.
- 2026-09-16 — Client role expanded to allow task **creation**, matching ProofHub behavior. Clients can POST `/tasks` (including assigning a project member) but cannot PATCH, move, or DELETE tasks — including tasks they created themselves — so the rest of the permission model stays unchanged: still comment (with attachments), still view/download files, still view (not log) time, still no Files-section upload. This is a documented reversal of the 2026-09-14 "Client/viewer is GET-only always" task-write rule, not a silent drift. Superseded the same day by ownership-based mutate (see above).
- 2026-09-14 — Tasks module (Section 3 module 4): one `tasks.position` integer is shared by Kanban and table view (no `table_position` column). Reorder/move sends `{ stageId, index }`; the server locks the affected list(s) and compact-rewrites `0..n-1` (last writer wins). `due_date` is calendar `YYYY-MM-DD` (`@db.Date`), never timestamptz. Members may write tasks/labels; only org admin/manager write task lists. Client/viewer task writes were GET-only at ship time; that create restriction was reversed on 2026-09-16 (see above). Nested subtasks return `TASK_NESTING_NOT_ALLOWED` (service check plus mapped DB trigger). TaskDependency CRUD is deferred to module 8. `task_assigned` / `task_updated` publish to Redis `pm.events` with `payload.orgId` for SSE fan-out; Node does not send email. Task/board lists are the full set (no cursor pagination), same skip as orgs/projects.
