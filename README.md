# CodersMind PM Tool

Internal multi-tenant project management tool (ProofHub-style). This is **not** a public self-serve SaaS: there is no public signup, billing, or plan gating. Client organizations are provisioned by us.

This repo is a **monorepo**: Node API, React frontend, Go services, and Docker/infra config live together.

## Stack (locked)

| Layer | Choice |
| --- | --- |
| API | Node.js + **Fastify** + TypeScript |
| Frontend | React (Vite) + TypeScript + TailwindCSS |
| Go services | notifications, background jobs, realtime (SSE) |
| Database | PostgreSQL (`timestamptz` UTC) + **Prisma** |
| Cache / broker | Redis |
| Object storage | Cloudflare R2 (hosted; separate `pm-tool-dev` bucket in local/dev) |
| Local mail | Mailpit (catch-all SMTP; Google Workspace SMTP is not wired yet) |
| Reverse proxy | Nginx |
| Orchestration | Docker Compose |

## Repository layout

```
apps/api                     Fastify API (Prisma): auth, orgs/invites, projects, tasks, comments,
                             attachments, time, Gantt, notifications, overview, discussions, proofing
apps/web                     React frontend (Vite + Tailwind): app shell, projects, board/table/Gantt,
                             task detail, overview, discussion, proofing, team
services/notification-service
services/job-service
services/realtime-service
packages/event-contract      Shared Node/Go event schema (Section 3a)
packages/redisutil           Shared Go Redis startup ping/retry used by all Go services
infra/                       Nginx + observability configs (later)
docker-compose.yml           Local stack skeleton
```

## Prerequisites

- Git
- Docker Desktop (or Docker Engine + Compose v2)
- Node.js 22+ (for Prisma migrate/seed under `apps/api`)

Go is **not** required on the host: the Go services build and run in Docker.
To run their tests without installing Go:

```bash
docker run --rm -v "$PWD:/src:ro" -e GOFLAGS=-buildvcs=false -e GOCACHE=/tmp/gocache -w /src/services/realtime-service golang:1.22-alpine go test ./...
```

## Local setup

1. Clone the repo and use the `dev` branch:

   ```bash
   git clone https://github.com/santanu-CM/codersmind-pm-tool.git
   cd codersmind-pm-tool
   git checkout dev
   ```

2. Copy environment defaults:

   ```bash
   cp .env.example .env
   ```

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Start local infrastructure:

   ```bash
   docker compose up -d
   ```

4. Confirm the default services:

   | Service | Check |
   | --- | --- |
   | Postgres | `localhost:5433` (user/password/db: `pmtool` / `pmtool` / `pmtool`) — host 5433 maps to container 5432 so Windows `postgresql-x64-18` can keep 5432 |
   | Redis | `localhost:6380` (host 6380 maps to container 6379 so Windows/WSL can keep 6379) |
   | Mailpit UI | http://localhost:8025 — SMTP on `localhost:1025` |
   | MinIO | S3 API `localhost:9000`, console http://localhost:9001 (`pmtool` / `pmtoolminio`), bucket `pm-tool-dev` created by `minio-init` |

   ```bash
   docker compose ps
   ```

5. Apply the Prisma schema and seed local fixtures (two orgs for tenant-isolation tests):

   ```bash
   cd apps/api
   cp .env.example .env
   npm install
   npx prisma migrate deploy
   npx prisma db seed
   ```

   PowerShell (from `apps/api`):

   ```powershell
   Copy-Item .env.example .env
   npm install
   npx prisma migrate deploy
   npx prisma db seed
   ```

   Seed password for every local user: `DevPassword123!`

   | Account | Email |
   | --- | --- |
   | Platform super-admin | `platform@codersmind.local` |
   | Acme admin | `admin-a@acme.example` |
   | Acme member | `member-a@acme.example` |
   | Globex admin | `admin-b@globex.example` |
   | Globex member | `member-b@globex.example` |

   Do not let later `prisma migrate dev` drop `search_vector` — those generated columns live only in SQL.
   The same applies to the SQL-only CHECK constraints and partial unique indexes (for example
   `task_attachments_file_not_on_comment`). Use `prisma migrate deploy` to apply migrations.

6. Start the API (from `apps/api`):

   ```bash
   npm run dev
   ```

   Auth (no public register). Login:

   ```bash
   curl -X POST http://localhost:3000/api/v1/auth/login \
     -H "Content-Type: application/json" \
     -d "{\"email\":\"admin-a@acme.example\",\"password\":\"DevPassword123!\"}"
   ```

   API tests: `npm test` in `apps/api` (a few concurrency tests use the local Postgres).
   Type-check: `npx tsc --noEmit`.

   If Prisma reports `P1001: Can't reach database server at localhost:5433` while
   Docker is healthy, IPv6 `localhost` is not reachable on your machine — use
   `127.0.0.1` in `DATABASE_URL` and `REDIS_URL` instead.

7. Start the frontend (from `apps/web`):

   ```bash
   npm install
   npm run dev
   ```

   http://localhost:5173 — Vite proxies `/api` to the host API on port 3000.
   Sign in with a seed account (e.g. `admin-a@acme.example` / `DevPassword123!`).
   There is no public register page. Invite links use `/invite/accept?token=...`.
   Password reset links use `/reset-password?token=...`.

Stop Compose:

```bash
docker compose down
```

Data for Postgres, Redis, and MinIO lives in named Docker volumes (survives `down`; use `docker compose down -v` only if you intend to wipe local data).

## Git workflow

Two branches only for MVP:

- **`dev`** — default branch; all local work and feature commits land here.
- **`production`** — what will be deployed to the VPS later. Update it only by merging from `dev` after testing.

Do not commit directly to `production`. Do not commit `.env` files.

## Full stack in Docker (Section 6)

```bash
docker compose up -d --build
docker compose ps        # every long-running service should show (healthy)
```

| What | URL |
|---|---|
| Web app (Nginx: React build, `/api` → API, `/events` → SSE) | http://localhost:8088 |
| API direct (debug) | http://localhost:3011/healthz |
| Grafana (admin / admin; change via `GRAFANA_ADMIN_PASSWORD`) | http://localhost:3002 |
| Prometheus (targets, alerts) | http://localhost:9090/targets |
| Mailpit / MinIO console | http://localhost:8025 / http://localhost:9001 |
| Go service metrics | http://localhost:8081/metrics, :8082, :8083 |

The API container runs `prisma migrate deploy` on start. Seed it from the host the usual way (`npm run prisma:seed` in `apps/api`, using `DATABASE_URL` on port 5433).

Grafana loads four dashboards from the **PM Tool** folder: API latency & errors, Go services & email, Postgres health, and System resources. Logs are in Explore → Loki (`{service="api"}`, `{service="web"}`, ...). Alert rules live in `infra/prometheus/alerts.yml`. After editing them, run `curl -X POST localhost:9090/-/reload`. Dashboards are generated, so edit `infra/grafana/generate-dashboards.mjs` and run it with `node`.

Host-side dev still works. Start only the data services (`docker compose up -d postgres redis mailpit minio minio-init`), then run vite and the API on the host as described above. Don't also run the Compose `api` or the Go services against the same Redis consumer groups unless you mean to.

PgBouncer is opt-in: `docker compose --profile pgbouncer up -d pgbouncer`.

After changing Go or app code, rebuild the image (`docker compose up -d --build <service>`). A running container keeps the old build until you do.

Service notes: `services/notification-service/README.md`, `services/job-service/README.md`, `services/realtime-service/README.md`. For realtime, the frontend must re-request a ticket and open a new EventSource on error. See PROJECT.md Section 4 step 9.

## What is not built yet

Not in this repo yet:

- Global search, the five fixed reports, CSV import (background job + wizard)
- Project Files / Time / Calendar tabs, Home dashboard, Everything views
- API and web Dockerfiles, Nginx config, PgBouncer wiring, observability configs
- GitHub Actions CI/CD (Section 6)
- Real Cloudflare R2 or Google Workspace SMTP credentials (notification-service
  supports SMTP auth + TLS via `SMTP_TLS`, `SMTP_USERNAME`, `SMTP_PASSWORD`)

See [STATUS.md](STATUS.md) for progress and [PROJECT.md](PROJECT.md) for the full MVP spec.
