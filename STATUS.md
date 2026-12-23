## Current Status — 2026-10-29

### Done
- [x] GitHub repo created, dev + production branches, .gitignore, README
- [x] Brand/design system finalized (typeface + palette confirmed) & Tailwind theme set up
- [ ] Local docker-compose stack running (full pipeline mirrored locally)
- [x] Schema designed & migrated (UTC timestamptz confirmed on all tables)
- [ ] Field encryption/hashing inventory approved
- [x] Org onboarding flow + invite system built (Section 3d)
  — API + accept UI were done earlier; invite **send** UI + org Team
  page (`/team`) and project members on Overview landed 2026-09-23
  ([DECISIONS.md](DECISIONS.md))
- [x] Tenant isolation test suite passing (Section 3d)
- [ ] CSV import pipeline built (Section 3e)
- [ ] Global search (Postgres full-text + pg_trgm) built (Section 3f)
- [x] i18n foundation in place (react-i18next wired, backend error codes) (Section 3g)
- [x] Event contract defined (Node <-> Go)
- [ ] Scale architecture note + load test plan approved
- [x] Auth module (backend + frontend)
- [x] Projects module
- [x] Project Overview Summary + Activities (burnup snapshots Option B,
  due donut, time logged, timesheets My/All, paginated activities, People
  tab; `recharts`; job-service daily upsert — [DECISIONS.md](DECISIONS.md))
- [x] App shell nav IA — sidebar Home/Projects/Everything/Reports; no
  top-bar project switcher; `/projects` list+search+create (admin|manager);
  per-project tabs; Task at `/tasks/board`|/table with legacy redirects;
  Gantt wired; Discussion Slice A–D + E1 + E2 + F1 + F2 wired; other tabs/Everything/Reports Coming soon
  ([DECISIONS.md](DECISIONS.md))
- [x] Real Task List containers — Stage rename (`stages`/`stageId`);
  TaskList required FK + General backfill; Task-tab rail + `?list=` filter;
  admin|manager list CRUD ([DECISIONS.md](DECISIONS.md))
- [x] Tasks/subtasks module
- [x] Kanban board (frontend, dnd-kit drag-and-drop, manually verified by
  real pointer drag — POST /move confirmed firing correctly; admin/manager
  stage/column add/rename/reorder/delete UI — [DECISIONS.md](DECISIONS.md))
- [x] Table view (frontend, Section 4 step 4 — sortable/filterable list
  reusing GET /board; Status filter from stages; click title opens the task detail modal)
- [x] Gantt chart view (TaskDependency CRUD + cycle check + GET /gantt;
  `@svar-ui/react-gantt` MIT; client read-only; reschedule via task PATCH;
  no auto-cascade — [DECISIONS.md](DECISIONS.md))
- [x] Discussion Slice A — topics + plain-text messages, cursor pagination,
  create-only `discussion_message_added`, Coming soon replaced
  ([DECISIONS.md](DECISIONS.md)) — **fully closed 2026-09-26**
  — Verification tiers:
  - **Implemented:** code + migration complete
  - **Automated verification:** discussions unit/isolation/event tests;
    comments regression **21/21**; after redis-consumer fix, discussions +
    comments isolation **15/15**
  - **Runtime/database verification:** migrate deploy applied; schema
    confirmed; API **20/20 PASS**; N+1 = 1 LEFT JOIN aggregate (observed);
    SSE create-only path PASS
  - **Browser verification:** create/post/reply/moderate-delete/client
    post/empty/loading/forged-id/Load older/deep-link/unauthorized project;
    cross-org **403** (matches global `requireOrgContext` + comments
    precedent — documented in DECISIONS, not a Discussion deviation)
  - **Latency reconciliation:** message POST was ~5s due to shared Redis
    client + consumer `BLOCK:5000`; fixed via `redis.duplicate()` in
    `app.ts` — post-fix avg ~140ms
- [x] Discussion Slice B — project categories, title/category PATCH,
  archive/unarchive, soft trash/restore, list `lifecycle` + category
  filters; dropped Discussion `@updatedAt` (message-create bump only)
  ([DECISIONS.md](DECISIONS.md)) — **fully closed 2026-09-26**
  — Verification tiers:
  - **Implemented:** migration `20260926140000_discussion_slice_b`;
    `discussion_categories` + Discussion `category_id`/`archived_at`/
    `deleted_at`; app-managed `updatedAt`; OpenAPI v0.2; FE lifecycle tabs
  - **Automated:** discussions unit/isolation/events **21/21**; comments
    regression **21/21** (combined vitest **42/42**)
  - **Runtime/database:** `prisma migrate status` → up to date (14 migs);
    DB `\d` confirms columns/indexes/FKs; **0 triggers** on discussions;
    `verify-discussion-slice-b-full.ts` **71/71 PASS** (updatedAt matrix,
    categories, lifecycle, 4-role auth, isolation, cursors);
    `verify-discussion-slice-b.ts` **12/12 PASS**; Slice A runtime
    **20/20 PASS**; SSE `discussion_message_added` PASS (no edit/delete)
  - **Browser:** Active/Archived/Trash; create category; create+assign
    topic; rename (list order preserved); archive banner + composer
    hidden; Active excludes archived; deep-link preserves archived;
    messages retained; category delete clears assignment (API+DB);
    filter by category; member cannot open trashed (API 404)
  - **Defect fixed during verification:** write to trashed topic returned
    `DISCUSSION_NOT_FOUND` instead of `DISCUSSION_TRASHED` — corrected
    `requireWritableDiscussion` / `requireEditableDiscussion` to emit
    approved distinct codes
- [x] Discussion Slice C1 — mentions → in-app + email + personal SSE
  ([DECISIONS.md](DECISIONS.md)) — **CLOSED 2026-09-26**
  - **Implemented:** explicit create-time `mentionUserIds` (max 20, dedupe,
    author self-excluded); `NotificationType.mention`; Redis
    `discussion_notify` with `recipientUserId` + `reason=mention`; message
    TX then per-recipient notif (task_assigned pattern); edit/delete do
    **not** fan-out mentions; Go email “mentioned you”
  - **Verification:** discussions/comments/notifications Vitest green;
    `verify-discussion-slice-c1.ts` messageId-scoped (no cumulative history);
    multi-recipient + personal SSE + Mailpit; Slice B regression held
  - **Deferred (not C1):** subscribers / `discussion_message` (C2);
    edit-mention notifications; edit/delete SSE; prefs/digests;
    `notification_deliveries`
- [x] Discussion Slice C2 — subscribers + fan-out union
  ([DECISIONS.md](DECISIONS.md)) — **CLOSED 2026-09-26**
  - **Implemented:** `discussion_subscribers`; creator + first-message-
    author auto-subscribe (idempotent); subscribe/unsubscribe/list;
    archived blocks subscribe (unsubscribe ok); trash/restore retain rows;
    recipient set `R = M ∪ S` with mention wins → one row per user
    (`mention` | `discussion_message`); `reason` subscription|mention;
    FE Subscribe control + bell copy; Go “posted in” email branch
  - **Verification:** unit/isolation C2 cases; `verify-discussion-slice-c2.ts`
    messageId-scoped; `verify-discussion-c2-sse-mail.ts` (SSE + Mailpit);
    Slice A/B + comments/notifications regression held
  - **Deferred (not C2):** edit-mention notifications; edit/delete SSE;
    notification prefs/digests; `notification_deliveries`
- [x] Discussion Slice C3 — **CLOSED 2026-09-26** (C3-A + C3-B)
  ([DECISIONS.md](DECISIONS.md)) — notification/subscriber scope complete
  - **C3-A:** active+project-visible subscriber list/count; Subscribed
    a11y; Escape/outside dismiss; mention helpers; bell unavailable copy
  - **C3-B:** fan-out perf R=1/5/20 (confirm p95 all &lt;300ms; R20≈288ms —
    **no** perf code change); N+1 audit (batched mentions + IN users;
    bell 1 query); security 15/15; acceptance 20/20; Go
    `discussion_notify` handler tests; A/B/C1/C2 + vitest 65/65 regression;
    browser matrix (Member+Admin dual session; mention/subscription bell;
    archived no compose; tablet popover fix; deep-link from bell)
  - **Ops note:** heavy R=20 measurement can saturate local
    `SMTP_DAILY_LIMIT` (1800) — reset Redis
    `pm.notification.smtp.sent:YYYY-MM-DD` before Mailpit gates
  - **Deferred (not C3):** edit/delete SSE; edit-mention notify; prefs/
    digests/outbox/`notification_deliveries`; Tiptap; threading/
    reactions/attachments; Proofing; Desktop Notification API
- [x] Discussion Slice D — private visibility — **CLOSED 2026-09-29**
  ([DECISIONS.md](DECISIONS.md))
  - **Implemented:** `DiscussionVisibility` + `discussion_participants`
    (migration `20260929120000_discussion_slice_d`); public default;
    private read = participant or Admin/Manager, else
    `DISCUSSION_NOT_FOUND`; participant cap 50; private mentions require
    participant status; page-sync stays `discussion_message_added`
    (org-wide when public, `recipientUserId` when private)
  - **Automated:** realtime hub `go test ./internal/hub` **10/10 PASS**
    (Go 1.22 container; host `go` absent); discussions/comments/notifications
    Vitest **75/75** (discussions 33+11+2, comments 11+9+1, notifications 8)
  - **Runtime:** Slice A **20/20**; Slice B full **71/71** (FAIL 0) + smoke
    **12/12**; C1 **10/10**; C2 **9/9**; C3 security **15/15** (FAIL 0);
    C3 acceptance **20/20** (FAIL 0); page-sync SSE
    `discussion_message_added` **PASS**
  - **Browser:** member private create + mention picker; non-participant
    hidden (list + direct URL); Admin read/moderate without a participant
    row; live page-sync; archive/trash/restore; participant remove/re-add;
    Client may create a private topic
  - **Still not started:** E, F, P0, G, H
- [x] Discussion Slice E1 — threading — **CLOSED 2026-09-30**
  ([DECISIONS.md](DECISIONS.md))
  - **Implemented:** one-level replies via `parent_message_id` (migration
    `20260930120000_discussion_slice_e1`, **applied to local DB only**);
    top-level-only message list + `replyCount`; replies GET/POST endpoint;
    `DISCUSSION_REPLY_NESTING`; private-topic rules unchanged; replies
    notify via existing C1/C2 path; optional `parentMessageId` on
    `discussion_message_added`; parent delete cascades replies (confirm +
    audit `deletedReplyCount`); OpenAPI v0.6.0; FE split into
    `MessageItem`/`ThreadPanel`/`Composer`; auto-scroll fix
  - **Automated:** API vitest **300/300** (31 files; E1 adds 12 unit +
    4 isolation + 1 events); web `tsc` clean; web node tests **14/14**;
    Go realtime (auth/fanout/filter/hub/sse) and notification
    (handler/ratelimit) `go test` **PASS** (Go 1.22 container)
  - **Runtime:** `verify-discussion-slice-e1.ts` **18/18** groups PASS;
    EXPLAIN ANALYZE top-level list 0.17ms and replies 0.19ms (index scan),
    reply count 0.68ms (index-only)
  - **Regression A–D:** Slice A **20/20**; B full **71/71**; B smoke
    **12/12**; C1 **10/10**; C1-SSE, C1-multi PASS; C2 **9/9**; C2
    SSE+mail PASS; C3 acceptance **20/20**; C3 security **15/15**;
    page-sync SSE PASS; browser-support OK. Known script issues passed on
    rerun: B smoke hit login **429** after B full (rerun after 60s), SSE
    script timing race (AbortError before listener attached)
  - **Browser:** collapsed/expand threads + Load older replies with scroll
    held; live reply without reload; reply-to-reply single composer, no
    auto-mention; reply mention → bell + Mailpit (topic-level link);
    edit/delete reply; top-level Load older no jump; parent delete confirm
    with reply count + DB cascade; archived read-only; private topic
    (participant sees replies, participant-only mentions, non-participant
    Client 404, Admin reads/moderates); Client own-reply menu only; 768px
    no overflow; timestamps in user timezone
  - **Known, not E1:** existing API `tsc` errors outside E1 code;
    topic-header title/subscribe overlap at narrow width
  - **Still not started:** E2, F, P0, G, H
- [x] Discussion Slice E2 — reactions — **CLOSED 2026-09-30**
  ([DECISIONS.md](DECISIONS.md))
  - **Implemented:** `discussion_message_reactions` + enum
    `DiscussionReactionType` (six stable keys; migration
    `20260930150000_discussion_slice_e2`, **applied to local DB only**);
    `PUT|DELETE .../messages/:messageId/reactions/:type` returning
    `{ messageId, reactions[{ type, count, reactedByMe }] }`; `reactions`
    on message/reply/edit responses; two audit actions; OpenAPI v0.7.0;
    FE `MessageReactions` (chips + Add reaction picker, optimistic update
    with rollback) wired into `MessageItem` for top-level messages and
    replies
  - **Automated:** API vitest **315/315** (31 files; E2 adds 11 unit +
    4 isolation; discussions 78 = 56 unit + 19 isolation + 3 events);
    web `tsc` clean; web node tests **19/19** (E2 adds 5); Go realtime and
    notification `go test` **PASS**
  - **Runtime:** `verify-discussion-slice-e2.ts` **14/14** groups PASS —
    all six types, duplicate PUT, idempotent DELETE, multi-type,
    per-viewer `reactedByMe`, audit only on change (8 added / 1 removed),
    unknown/Unicode type 400, forged/cross-topic 404, cross-org 403,
    private rules, no `updatedAt` change, no `pm.events` entry / SSE event
    / notification, archived + trashed 409, parent-delete cascade.
    EXPLAIN ANALYZE: summary `groupBy` 0.12–1.0ms and viewer-row query
    0.08ms, both index-backed (tiny table → planner uses
    `(org_id, user_id)`; not re-checked at volume)
  - **Regression A–E1:** Slice A **20/20**; B full **71/71**; B smoke
    PASS; C1 **10/10**; C1-multi PASS; C2 PASS; C2 SSE+mail PASS; C3
    acceptance **20/20**; C3 security **15/15**; page-sync SSE PASS;
    browser-support OK; E1 **18/18** groups. C1-SSE received its
    `discussion_notify` but crashed on the script's own post-receipt
    abort (race, not E2); PASS on rerun with
    `NODE_OPTIONS=--unhandled-rejections=warn`
  - **Browser:** admin adds Thumbs up (chip pressed, count 1); member sees
    it unpressed, adds same (2) and Heart via picker, removes Heart (chip
    gone); client adds same (3); rapid double-click settles to server
    state (DB + audit remove→add in click order); reply reaction isolated
    from parent; `aria-pressed` / `aria-expanded`; Arrow/Home/End
    wrap-around focus; Escape closes and refocuses trigger; click-outside
    closes; archived topic chips disabled with no picker; private topic
    participant reacts, non-participant Client gets not-found;
    `Discussion.updatedAt` unchanged
  - **Not directly observed:** Enter/Space activation of picker options.
    The options are native `<button>` elements; the browser tool
    dispatches keydown/keyup without the activation event, so key
    activation could not be observed. Mouse activation was verified.
  - **Known, not E2:** existing API `tsc` errors outside E2 code;
    topic-header title/subscribe overlap at narrow width
  - **Still not started:** F, P0, G, H
- [x] Discussion Slice F1 — message attachments (storage/API/link/delete +
  basic previews) — **CLOSED 2026-10-01** ([DECISIONS.md](DECISIONS.md))
  - **Implemented:** `discussion_message_attachments` (migration
    `20261001120000_discussion_slice_f1`, **applied to local DB only**);
    presigned direct upload `POST .../attachments/uploads` → browser PUT →
    `POST .../attachments` (HEAD + size + magic-byte check, draft row);
    `attachmentIds` on message/reply create; `attachmentIds` /
    `removeAttachmentIds` on author edit; `GET .../attachments/urls`
    (batched, ≤50), `GET .../attachments/:id/download`,
    `DELETE .../attachments/:id`; `attachments` metadata on message/reply
    responses (one query per page); four error codes; two audit actions;
    OpenAPI v0.8.0. FE: Composer attach + paste + draft chips, attachment
    strip (image thumbnails from original files, PDF cards, open in new
    tab), author edit add/remove, delete with confirm, inline
    `DISCUSSION_MESSAGE_EMPTY` / limit / invalid errors
  - **Automated:** API vitest **340/340** (32 files; F1 adds 21 unit +
    4 isolation; discussions 103 = 77 unit + 23 isolation + 3 events);
    API `tsc` unchanged at 47 pre-existing errors (none in F1 code); web
    `tsc` clean; web discussion helper tests **21/21** (adds
    `attachmentHelpers.test.ts`); no lint errors. No Go changes; Go tests
    not rerun
  - **Runtime (real API + Postgres + MinIO):**
    `verify-discussion-slice-f1.ts` **17/17** groups PASS — direct upload
    (exact bytes/type back), upload-init returns no key, svg / >25 MiB /
    empty rejected, complete-before-PUT 400, storage refuses wrong-length
    PUT, out-of-band wrong size and text-as-PNG 400, attachment-only
    message + reply, link refusals (other user's draft / linked / other
    topic), draft ownership, delete matrix (author / moderator /
    client-own OK, client on member 403, moderator file-edit 403),
    last-file 409 via delete and edit, 10-file cap, private-topic 404,
    cross-org 403, cross-project 404, archived/trashed 409, parent delete
    removes reply rows + objects (audit `deletedAttachmentCount`), 128
    responses with no key, no new `pm.events` / notification types.
    N+1: real service with query-logged Prisma — list 1 attachment query
    for 5 messages / 12 files; replies 1. EXPLAIN: index-backed with seq
    scans off (64-row table → default seq scan; not re-checked at volume)
  - **Regression A–E2:** Slice A **20/20**; B full **71/71**; C1
    **10/10**; C2 PASS; C3 acceptance **20/20**; C3 security **15/15**;
    E1 **18/18** groups; E2 **14/14** groups
  - **Browser:** draft chips + Post enabled with empty text after upload;
    attachment-only post shows thumbnail + PDF card, no empty body line;
    11 thumbnails from one batched URL request; PDF opens in a new tab via
    a private presigned GET (not popup-blocked); edit Save disabled when
    removing the last file of an empty message; save removed row + MinIO
    object; reply with image; delete with confirm; inline 409 message;
    Client opens files, no delete on others' files, Attach available
  - **Verification environment note:** API ran on port 3010 with a
    temporary Vite proxy config (port 3000 was occupied by an unrelated
    local project); both stopped and the temp config removed afterwards.
    OpenAPI YAML reviewed by hand, not machine-parsed (no parser installed)
  - **Known, not F1:** existing API `tsc` errors outside F1 code;
    topic-header title/subscribe overlap at narrow width
  - **Still not started:** F2, P0, G, H
- [x] Discussion Slice F2 — attachment preview & UX (lightbox,
  keyboard/accessibility, original-filename download, drag-and-drop,
  expired-link refresh) — **CLOSED 2026-10-08**; completes the Discussion
  attachment scope ([DECISIONS.md](DECISIONS.md))
  - **Implemented:** image lightbox (prev/next, counter, Download, Close,
    backdrop close, scroll lock, live announcement); keyboard (arrows,
    Home/End, no wrap, Tab trap, Escape + focus return to the last-viewed
    thumbnail); optional `?disposition=attachment` on the Discussion
    download endpoint signing an original-filename
    `Content-Disposition` into the presigned GET (inline default
    unchanged; `TaskAttachment` unchanged; OpenAPI v0.9.0); drop zones on
    Composer and author edit form + page-level drop guard; one-shot URL
    refresh with "Preview unavailable" + Retry. No migration, no new
    error codes, events, notifications or audit actions
  - **Automated:** API vitest **347/347** (32 files); API `tsc` unchanged
    at 47 pre-existing errors (none in F2 code); web `tsc` clean; web
    helper tests **31/31** (16 suites, 4 files); no lint errors. No Go
    changes; Go tests not rerun
  - **Runtime (real API + Postgres + MinIO):**
    `verify-discussion-slice-f2.ts` **13/13** groups PASS — inline
    default unchanged; `attachment` returns original filename (PDF and
    image, member and Client) with bytes/type unchanged; tampered or
    removed signed disposition → 403 from storage; invalid query → 400;
    4-image batch in one call; expired preview + download URLs → 403 and
    re-requested URLs work; private topic non-participant 404,
    participant/admin OK; archived readable with writes 409; trashed
    member 404 / admin 200; Client download OK, delete of others' file
    403; cross-org 403 with no URL; cross-project 404; 57 responses with
    no key; no new `pm.events` / notification types
  - **N+1:** download 5 SQL (inline = attachment, 1 attachment lookup);
    listMessages 10 SQL with 1 attachment query; listReplies 1;
    4-image URL batch 1
  - **Regression A–F1:** F1 **17/17** groups; Slice A **20/20**; B full
    **71/71**; C1 **10/10**; C2 PASS; C3 acceptance **20/20**; C3
    security **15/15**; E1 **18/18** groups; E2 **14/14** groups
  - **Browser:** lightbox opens at the clicked image, ArrowRight
    1→2 of 4, Escape closes with focus back on the thumbnail, Tab trapped,
    image click does not close; expired URL on open refreshed once and
    loaded; Download from PDF card (`Spec_sheet.pdf`) and lightbox
    (`green-tall.png`) with correct filename, no navigation; PDF opens
    inline in a new tab; drag-and-drop single PNG posted, txt / svg /
    26 MB rejected, 11 files → 10 chips + limit notice, edit-form drop
    saved, stray drops blocked, text drag ignored; 390px no horizontal
    overflow (icon-only Download); 768px full-viewport dialog with scroll
    lock; private topic participant view + download (single image: no
    counter/prev/next); archived topic read-only (no composer or drop
    zone) with lightbox + download working; Client views, navigates and
    downloads, no delete controls, private topic hidden and direct URL
    shows "unavailable"
  - **Storage/security:** private MinIO/R2 bucket and presigned URLs
    kept; no `r2Key` in API JSON or DOM (the object path appears only
    inside presigned URLs, as in F1/TaskAttachment); 25 MiB, image+PDF
    types, 10-per-message limit and attachment permissions unchanged;
    downloads/URL reads emit no events
  - **Known limitations:** Enter/Space activation of the thumbnail
    buttons was not directly observable — the browser tool sends
    keydown/keyup without native button activation, so thumbnails were
    opened by click (Escape and arrow keys were exercised directly). The
    full 5-minute expiry wait was not repeated in the final run (the
    script skips waits over 90s and checks a re-requested URL instead);
    the earlier short-expiry run (20s presigned GET) passed the full
    expired-URL → 403 → refresh path. The 768px screenshot showed a
    repeated header strip from the hidden-tab capture; the DOM had a
    single full-viewport dialog. Synthetic drag events ignore
    `dropEffect`, so the drop cursor was not checked
  - **Verification environment note:** API on port 3010 (port 3000 is an
    unrelated local project); short-expiry checks used a temporary
    `R2_PRESIGN_GET_EXPIRES_IN=20s` instance that was then stopped and
    replaced by a normal-expiry instance, which ran all final gates.
    Web ran via the untracked `apps/web/vite.local-3010.config.ts`
  - **Known, not F2:** existing API `tsc` errors outside F2 code;
    topic-header title/subscribe overlap at narrow width
  - **Still not started:** P0, G, H
- [x] Proofing **P0a** (image slice) — **CLOSED** 2026-10-23 ([DECISIONS.md](DECISIONS.md))
- [x] Proofing **P0b** (PDF slice: `pdfjs-dist`, multipage, per-page annotations) —
  **CLOSED** 2026-10-23 after browser + CORS/Range acceptance
  ([DECISIONS.md](DECISIONS.md))
  - **API runtime:** `verify-proofing-p0a.ts` — **23/23 PASS**
  - **API unit:** proofing vitest **35/35**; web `proofHelpers` **17/17**
  - **CORS/Range:** `probe-minio-cors.ts` — OPTIONS **204** + ACAO; Range GET
    **206** + `Content-Range` / `Accept-Ranges`. Browser fetch from
    `localhost:5173` to presigned MinIO URL: **206** + ACAO (same origin policy)
  - **Browser (Vite `localhost:5173`, API `3010`):** 2-page PDF renders (**2**
    canvases), pin + box saved via UI, zoom **200%** and viewport resize keep
    markers at normalized **(0.5, 0.5)** vs page canvas; image proof
    (`landing-mock.png`) still uses `<img>` (no PDF canvas); Discussion comment
    attachments remain `PROOF_NOT_SUPPORTED` (runtime verifier)
  - **Not in P0b:** P0c; HTTP 429 test; Go tests on host
- [x] Proofing **P0c** (versions, approval, version switcher) — **CLOSED**
  2026-10-24 ([DECISIONS.md](DECISIONS.md))
  - **API:** migration `20261024120000_proofing_p0c`; version family +
    approval + family delete; OpenAPI `proofing.yaml` v0.3
  - **Web:** `ProofPage` version switcher, approve/reject, upload new version
  - **API unit:** vitest proofing + attachments + isolation **53/53 PASS**
  - **Runtime:** `verify-proofing-p0a.ts` (P0a+P0b+P0c) **24/24 PASS**
- [ ] Discussion Slice G — Discussion × Proofing — **OPEN** (implementation
  complete 2026-10-29; design lock [DECISIONS.md](DECISIONS.md))
  - **Migration:** `20261029120000_discussion_slice_g` (composite unique before
    proof_root FK — required fix applied and deployed)
  - **API:** `discussion-proofing` module; B1 schema; family delete; OpenAPI
    `discussion-proofing.yaml`; realtime allow-list + private recipient fan-out
  - **Web:** `DiscussionProofPage`, message latest-chip + proof link/badge
  - **API vitest:** **97/97 PASS** (discussion-proofing 7, isolation 2,
    discussions.attachments 27, proofing 28, proofing-isolation 9,
    discussions-isolation 24)
  - **Runtime:** `verify-discussion-slice-g.ts` **15/15 PASS** (2026-10-29;
    incl. trashed-topic writes **409**, annotation rate limit **429**); API
    `3010`; **Go** `realtime-service` `go test ./...` **PASS** (Docker,
    monorepo mount); regressions F1 **17** groups, F2 **13**, P0a **24/24**
  - **Browser acceptance (2026-10-29 pass, partial):** observed on Vite `5173` +
    fixture `G Accept 1793266923209` — client **Approve** (image v2 → Approved +
    read-only); client **Reject** (PDF → Rejected + read-only); **private**
    proof URL as non-participant client → “That discussion could not be found.”;
    multipage PDF proof → **2** canvases + “Page 1 of 2” / “Page 2 of 2”. **Not
    observed in browser:** pin/box placement on image or PDF pages; **Upload new
    version** (file input); re-check **Open … in proof** from message + latest-
    chip-only after fresh `seed-discussion-g-acceptance.ts` (login form flaky in
    MCP — use session refresh inject or slow-type password).
  - **Manual close steps:** `cd apps/api && npx tsx --env-file=.env
    scripts/seed-discussion-g-acceptance.ts` → exercise proof links, annotate,
    upload on `5173`; re-run `verify-discussion-slice-g.ts`.
  - **H / pin notifications:** still deferred / unstarted
- [x] Comments (backend CRUD, client create/edit-own, admin/manager moderate; live smoke + Redis `comment_added`; 17 tests / 8 isolation)
- [x] File attachments (R2) [note: MinIO locally, same S3 API, env-swap
  to real R2 when deploying]
- [x] Time tracking (start/stop + manual; org+user unique running timer with
  live Postgres concurrent-start / P2002 test; client GET-only; no org-wide list)
- [x] Task detail panel/modal (frontend, Section 4 step 8 — centered
  two-pane modal matching ProofHub: field table left, Comments | Task
  history right; Files under Description as thumbnail grid; subtask drill-in
  via `?task=` + `?subtask=` stack; breadcrumb back to parent; Close always
  returns to board; time log in dialog; comment kebab + sticky composer;
  client comment-write / attachment+time read-only; live PNG upload+download e2e)
- [x] Multiple assignees per task (`task_assignees` join table; API
  `assigneeUserIds[]`; modal multi-select; board/table stacked avatars;
  due-date reminders per assignee — [DECISIONS.md](DECISIONS.md))
- [x] Task history (reuses `audit_logs`; hybrid old→new metadata; Comments |
  Task history tabs; GET `.../tasks/:taskId/history`; no description/comment
  bodies; no support-access rows; no backfill; `task_id` nullable FK
  ON DELETE SET NULL — [DECISIONS.md](DECISIONS.md))
- [x] In-app notifications + email for task_assigned / due_date_reminder
  (SMTP daily limiter; SSE personal filter user+org — [DECISIONS.md](DECISIONS.md))
- [ ] Reporting (5 fixed reports)
- [x] Go: notification-service
- [x] Go: job-service
- [x] Go: realtime-service
- [ ] Frontend real-time integration (SSE) [partial: notification bell wired;
  board/Gantt live invalidate still pending]
- [ ] Frontend UTC->local timezone conversion verified
- [ ] Docker/infra setup (incl. Go services, TZ=UTC on all containers)
- [ ] Observability stack live
- [ ] Load testing at 1,500 concurrent active user target completed
- [ ] Security pass complete (incl. field encryption implemented)
- [ ] Testing/QA pass complete

### Phase 0 baseline audit (2026-12-23, read-only)
- Builds and typechecks clean (API `tsc` is 0 errors; older "47 pre-existing"
  notes below are out of date). API vitest 447/447 and web 60/60, 3 runs each;
  Go tests pass in all 4 modules. No CI and no linter yet.
- No cross-tenant leak found: 117 org routes probed Acme vs Globex.
- Still open: concurrent dependency cycles; marking a column Done does not
  complete its tasks, so they still get overdue reminders; Gantt 1,000 cap
  (locked in DECISIONS.md) not implemented; login and password reset can reveal
  which emails exist; no rate limit on token refresh; vulnerable packages; seed
  not re-runnable.

### Phase 1 bug fixing (2026-12-23, first batch, uncommitted)
- [x] API survives a dropped Redis connection and reconnects
- [x] A refresh token can be used only once, even concurrently
- [x] Reminders only reach people who can still see the task
- [x] A failed reminder publish is retried on the next run
- [x] A failed invite publish no longer leaves a stuck invite or organization
- [x] Rate limits per signed-in user; login stays per IP

### Phase 1 bug fixing (2026-12-23, second batch, uncommitted)
- [x] Simultaneous dependency links can no longer form a loop
- [x] Changing the Done column completes or reopens its tasks, with history
- [x] Login and password reset no longer reveal which emails have accounts
- [x] A password reset link works only once, even concurrently
- [x] Limits on refresh, logout, reset confirm and member activate/deactivate

### Phase 1 follow-up (2026-12-23, uncommitted)
- [x] Invites: resend and cancel on the Team page
- [x] Using one password reset link cancels the user's other links
- [x] Login and reset timing no longer differs for unknown emails
- [x] `/version` on the Go services and `scripts/go-services.mjs`
- [ ] Awaiting approval: event outbox design (no table or migration yet)

### Worktrees (2026-12-23; nothing merged)
All under `.claude/worktrees/`, which Git ignores. Branch is `claude/<name>`.
"PC only" means the work is not on GitHub.
- `file-cleanup-job-a57e81`: uncommitted, PC only. Before merging: judge age by
  when a file was unlinked, not uploaded, and add the storage library to `go.mod`.
- `fixed-reports-bed87a`: uncommitted, PC only. Base for the Phase 4 reports;
  needs tests and screens.
- `global-search-52e7c4`: uncommitted, PC only. API and tests; needs its screen.
- `realtime-live-sync-eae040`: uncommitted, PC only. Unfinished: the
  realtime-service allow-list and web handling are missing.
- `infra-observability-b1eb89`: 4 local commits, PC only, never run. For Phase 4.
- `pending-work-list-fc7d80`, `slice-g-signoff-c28a25`: no work of their own.
  Commit `1f3faaf` (STATUS only), shared by all the above except
  `realtime-live-sync`, is also PC only.
- `project-dev-status-review-cd0cd0`: merged and on GitHub; only an editor
  launch file is local.
- Decisions: [DECISIONS.md](DECISIONS.md), 2026-12-23.

### In progress
- (none)

### Blocked / open questions
- Node API framework locked: Fastify. ORM locked: Prisma.
- Section 7 encryption inventory still pending except the documented [email-plaintext exception](DECISIONS.md).
- Go-owned `job_runs` / `due_date_reminder_sends` live in job-service migrations, not Prisma. `notification_deliveries` is still not created.
- Pagination growth-risk standing note in DECISIONS.md — Tasks/Board next.
- Discussion Slice A is **fully closed** (2026-09-26) including cross-org
  403 documentation and Redis consumer-connection latency fix.
- Discussion Slice B is **fully closed** (2026-09-26) — verification
  tiers complete (DB, updatedAt regression, categories, lifecycle, auth,
  browser, Slice A + comments regression).
- Discussion Slice C1 is **CLOSED** (2026-09-26) — mentions → in-app +
  email + personal SSE; verifier is messageId-scoped.
- Discussion Slice C2 is **CLOSED** (2026-09-26) — subscribers + `R=M∪S`
  fan-out; verifier is messageId-scoped.
- Discussion Slice C3 is **CLOSED** (2026-09-26) — C3-A + C3-B; Discussion
  notification/subscriber scope complete.
- Discussion Slice D is **CLOSED** (2026-09-29) — private visibility.
- Discussion Slice E1 is **CLOSED** (2026-09-30) — threading.
- Discussion Slice E2 is **CLOSED** (2026-09-30) — reactions.
- Discussion Slice F1 is **CLOSED** (2026-10-01) — message attachments
  (storage/API/link/delete + basic previews).
- Discussion Slice F2 is **CLOSED** (2026-10-08) — attachment preview &
  UX; completes the Discussion attachment scope. A–E2 and F1 remain
  CLOSED.
- Discussion Slice **G** — **OPEN** (2026-10-29): API/runtime/SSE **complete**
  (15/15 verifier; Go hub/policy tests); **browser** still missing interactive
  annotation + version-upload UI sign-off — see Done list entry. Slice **H**
  not started.
- Proofing **P0a, P0b, P0c CLOSED** (P0c 2026-10-24).
- Discussion attachment storage deferred to job-service cleanup work:
  abandoned drafts (never linked) and objects left by rejected
  `complete` calls (size/content mismatch) are not removed in F1.

### Next up
- Named follow-up: Discussion live sync — message edit/delete SSE.
- **Discussion Slice H** — desktop notifications (not started).
- Follow-ups (queued): project Time thin-wire; Calendar; project Files;
  Section 5 reports; Everything All Tasks/Time/Activities; Gantt list filter.
- After pagination confirm: Section 3e slice 2 (enqueue + Go consumer + invites).
