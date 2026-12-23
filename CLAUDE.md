# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Internal multi-tenant project management tool (ProofHub-style). Client companies are separate tenants that we provision by hand: there is no public signup, billing, or plan gating, and none should be added. Cross-org data leakage is always a critical bug.

## Project documents

- `PROJECT.md`: the full MVP spec, cited by section number in code comments and docs ("Section 3a"). `.cursor/rules/project-context.mdc` is an older near-copy; prefer `PROJECT.md`.
- `DECISIONS.md`: dated log of decisions not in the spec, newest first. Later entries supersede earlier ones and sometimes the spec. Search it before changing existing behaviour, and record new decisions here.
- `STATUS.md`: progress tracker. Link to `DECISIONS.md` from it rather than copying decisions in.

The stack is fixed. Ask before introducing a new library, pattern, or architectural change, and stop at the spec's "confirm with me" checkpoints (e.g. schema design, event contract).

## Commands

There is no root `package.json` or workspace; run npm inside each app. No linter is configured.

```bash
# Infrastructure (repo root): Postgres :5433, Redis :6380, Mailpit UI :8025, MinIO :9000/:9001
docker compose up -d

# Go services: first start, then rebuild whichever are outdated after a Go change
docker compose --profile go up -d --build
node scripts/go-services.mjs                               # --check only reports; --yes skips the question
node --test scripts/go-services.test.mjs

# API (apps/api), http://localhost:3000; needs apps/api/.env copied from .env.example
npm install
npx prisma migrate deploy
npx prisma db seed
npm run dev
npx tsc --noEmit
npm test
npx vitest run src/modules/comments/comments.test.ts   # one file
npx vitest run -t "part of a test name"                # by name

# Web (apps/web), http://localhost:5173; proxies /api to :3000 and /events to :8083
npm install
npm run dev
npm run build                                          # tsc --noEmit && vite build
npx tsx --test "src/**/*.test.ts"                      # all tests; pass a path for one file

# Go tests without Go installed (Git Bash may need MSYS_NO_PATHCONV=1)
docker run --rm -v "$PWD:/src:ro" -e GOFLAGS=-buildvcs=false -e GOCACHE=/tmp/gocache \
  -w /src/services/realtime-service golang:1.22-alpine go test ./...
# job-service store tests are skipped unless TEST_DATABASE_URL points at a migrated Postgres
```

- Web tests use `node:test`, not Vitest, and there is no npm script for them. Run them through `tsx`: plain `node --test` fails on extensionless imports.
- Most API tests use in-memory repositories; the `*-concurrency.test.ts` files need the local Postgres.
- `apps/api/scripts/verify-*.ts` are end-to-end checks against a running API and stack: `npx tsx --env-file=.env scripts/<name>.ts`.
- If port 3000 is taken, run the API with `API_PORT=3010` and Vite with `--config vite.local-3010.config.ts`.
- If Prisma reports `P1001` while Docker is healthy, use `127.0.0.1` instead of `localhost` in `DATABASE_URL` and `REDIS_URL`.
- Seed logins (e.g. `admin-a@acme.example`, `admin-b@globex.example`) all use `DevPassword123!`. The two orgs exist for tenant-isolation checks.

**Migrations:** full-text `search_vector` columns, several CHECK constraints, and partial unique indexes exist only in migration SQL, not in `schema.prisma`. `prisma migrate dev` may propose dropping them; remove those drops from any generated migration, and apply migrations with `migrate deploy`.

## Architecture

### Write and event flow

The Node API owns the Postgres schema and all business writes. After a write commits, it XADDs an event to the Redis stream `pm.events`. Each consumer has its own consumer group:

- **notification-service** (Go) sends email, with retries, a dead-letter stream, and a daily SMTP limit. Node never sends email itself.
- **realtime-service** (Go) filters events against an allow-list, fans out through Redis pub/sub per org, and pushes to browsers over SSE.
- **The API itself** consumes `due_date_reminder` to write in-app notification rows. Other in-app notifications are written directly by the API services.

**job-service** (Go) runs cron jobs: it publishes due-date reminders to the same stream and writes nightly burnup snapshots. Go-owned tables (`job_runs`, `due_date_reminder_sends`) are migrated from `services/job-service/migrations`, not Prisma.

### Adding or changing an event

Event names and payload types live in `packages/event-contract/src/index.ts`. Go has no generated types, so its side must be updated by hand. To reach browsers, an event must also be in `services/realtime-service/internal/policy/policy.go`.

- Events carrying tokens (`password_reset_requested`, `invite_created`) are listed in `never-broadcast.json`. They must never be broadcast, and their tokens never logged.
- Delivery is project-scoped and fails closed: an event without `projectId`, or whose membership lookup fails, reaches nobody. Personal events go only to the assignee or recipient.
- Broadcast payloads that are not personal carry ids only, no titles or content. Clients refetch through the API, which enforces visibility.

### API (`apps/api/src`)

Each feature in `modules/<name>/` is split into `routes` (guards, rate limits) → `controller` (zod parsing, response) → `service` (business rules, permissions) → `repository` (Prisma), plus `schemas` and `events`. All wiring is manual constructor injection in `app.ts`. Services depend on repository interfaces so tests can supply in-memory stores. OpenAPI files in `apps/api/openapi/` are maintained by hand alongside route changes.

- **Tenancy:** org routes use the `authenticate` and `requireOrgContext` guards (`plugins/auth-guards.ts`). The org comes from the `:orgId` param, the `X-Org-Id` header, or the JWT, and mismatches are rejected. Every query must filter by `orgId`.
- **Project visibility** is checked in services: admins and managers see every project in the org; members and clients need a `project_members` row. The realtime-service mirrors this rule, so change both together.
- **Platform super-admins** get no bypass on org routes. They have a separate read-only path (`requireSupportAccess`) that writes an audit log entry on every use.
- **Isolation tests:** most org-scoped modules have a `*-isolation.test.ts` (for orgs, `tenant-isolation.test.ts`). New org-scoped endpoints need cross-org cases.
- **Responses** use the envelope `{ success, data, error: { code, message } }`. Throw `AppError` with a stable code from `errors.ts`; the frontend translates codes, not messages.
- **Publishing:** wrap best-effort publishers in `createSafePublisher`, so a Redis failure does not return 500 for a committed write. Password-reset and invite events are deliberately not wrapped; invites are published inside the transaction that saves them, so a failure rolls back.
- **Rate limits** (`plugins/rate-limit.ts`) count per signed-in user. Public routes must set `keyGenerator: clientIpKey`.
- **Redis:** create connections with `createRedisClient` (`lib/redis.ts`); a client without an error listener takes the API down when Redis drops. Blocking reads need their own connection; sharing one stalls every XADD for seconds.
- **Files** go directly between the browser and object storage through presigned URLs, never through Node. MinIO stands in for Cloudflare R2 locally, using the same `R2_*` variables. Never expose storage keys in API responses.

### Web (`apps/web/src`)

Feature folders under `features/`, with routes in `App.tsx`. TanStack Query holds server state; React context is only for auth, org, and project selection.

- All API calls go through `apiRequest` in `lib/api.ts`, which unwraps the envelope, adds the org header, and does one shared token refresh on 401. Refresh tokens rotate, so parallel refreshes would invalidate each other.
- SSE connects with a 2-minute ticket. On error, request a new ticket and open a new `EventSource`; native reconnect loops on 401 (see `useRealtimeNotifications.ts`).
- Every user-facing string goes through i18next `t()`, with namespaces in `locales/en/*.json` registered in `i18n.ts`. Use interpolation, never concatenated fragments.

### Dates and times

Timestamps are `timestamptz` in UTC and leave the API as ISO 8601 with `Z`; convert to the user's timezone only at render. Due dates are calendar dates (`YYYY-MM-DD`), not instants, and must not shift with the timezone.

## Git

`dev` is the default branch and takes all work. `production` is updated only by merging from `dev`.
