## Current Status — 2026-09-10

### Done
- [x] GitHub repo created, dev + production branches, .gitignore, README
- [ ] Brand/design system finalized (typeface + palette confirmed) & Tailwind theme set up
- [ ] Local docker-compose stack running (full pipeline mirrored locally)
- [x] Schema designed & migrated (UTC timestamptz confirmed on all tables)
- [ ] Field encryption/hashing inventory approved
- [ ] Org onboarding flow + invite system built (Section 3d)
- [ ] Tenant isolation test suite passing (Section 3d)
- [ ] CSV import pipeline built (Section 3e)
- [ ] Global search (Postgres full-text + pg_trgm) built (Section 3f)
- [ ] i18n foundation in place (react-i18next wired, backend error codes) (Section 3g)
- [ ] Event contract defined (Node <-> Go)
- [ ] Scale architecture note + load test plan approved
- [ ] Auth module (backend + frontend)
- [ ] Projects module
- [ ] Tasks/subtasks module
- [ ] Kanban board
- [ ] Table view
- [ ] Gantt chart view
- [ ] Proofing/annotation tool
- [ ] Comments
- [ ] File attachments (R2)
- [ ] Time tracking
- [ ] Reporting (5 fixed reports)
- [ ] Go: notification-service
- [ ] Go: job-service
- [ ] Go: realtime-service
- [ ] Frontend real-time integration (SSE)
- [ ] Frontend UTC->local timezone conversion verified
- [ ] Docker/infra setup (incl. Go services, TZ=UTC on all containers)
- [ ] Observability stack live
- [ ] Load testing at 1,500 concurrent active user target completed
- [ ] Security pass complete (incl. field encryption implemented)
- [ ] Testing/QA pass complete

### In progress
- Section 3.1 backend Auth is complete (login, refresh, logout, password-reset; `password_reset_requested` published to Redis stream `pm.events`). Frontend auth pages are next.

### Blocked / open questions
- Node API framework locked: Fastify. ORM locked: Prisma.
- Section 7 encryption inventory still pending except the documented email-plaintext exception below.
- Go-owned tables (`notification_deliveries`, `job_runs`) are not in this Prisma schema.

### Decisions log
- 2026-09-10 — Email stored in plaintext (not encrypted), needed for login lookup, uniqueness constraint, and full-text search. Passwords remain hashed via bcrypt. This is an accepted, documented exception to Section 7's field encryption policy, not an oversight — revisit only if this changes.

### Next up
- Frontend auth pages (login, forgot password) + protected route wrapper.
- Section 3 module 2 — Organizations + members + invite acceptance (Section 3d).
