## Current Status — 2026-09-10

### Done
- [x] GitHub repo created, dev + production branches, .gitignore, README
- [ ] Brand/design system finalized (typeface + palette confirmed) & Tailwind theme set up
- [ ] Local docker-compose stack running (full pipeline mirrored locally)
- [ ] Schema designed & migrated (UTC timestamptz confirmed on all tables)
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
- Section 1d local docker-compose skeleton (Postgres, Redis, Mailpit). App/Go/observability services are Compose profiles only and do not start yet.

### Blocked / open questions
- Section 2: schema design must be shown and approved before writing migrations.
- ORM not locked yet (Prisma vs Drizzle) — confirm before Section 2 migrations.
- Node API framework locked: Fastify.
- Docker CLI was not on PATH on the machine that created this skeleton; run `docker compose up -d` locally to confirm Postgres/Redis/Mailpit.

### Next up
- Section 2 — PostgreSQL schema design (ERD + proposed migrations). Wait for approval before writing migration files.
