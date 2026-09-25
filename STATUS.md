## Current Status — 2026-09-23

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
  Gantt wired; other tabs/Everything/Reports Coming soon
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
- [ ] Proofing/annotation tool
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

### In progress
- (none)

### Blocked / open questions
- Node API framework locked: Fastify. ORM locked: Prisma.
- Section 7 encryption inventory still pending except the documented [email-plaintext exception](DECISIONS.md).
- Go-owned `job_runs` / `due_date_reminder_sends` live in job-service migrations, not Prisma. `notification_deliveries` is still not created.
- Pagination growth-risk standing note in DECISIONS.md — Tasks/Board next.

### Next up
- Smoke Overview Summary/Activities in the browser (need ≥2 snapshot days for burnup chart).
- Follow-ups (queued): project Time thin-wire; Discussion/Calendar; project Files; Section 5 reports; Everything All Tasks/Time/Activities; Gantt list filter.
- Proofing/annotation or remaining polish.
- After pagination confirm: Section 3e slice 2 (enqueue + Go consumer + invites).
