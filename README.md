# CodersMind PM Tool

Internal multi-tenant project management tool (ProofHub-style). This is **not** a public self-serve SaaS: there is no public signup, billing, or plan gating. Client organizations are provisioned by us.

This repo is a **monorepo**: Node API, React frontend, Go services, and Docker/infra config live together.

## Stack (locked)

| Layer | Choice |
| --- | --- |
| API | Node.js + **Fastify** + TypeScript |
| Frontend | React (Vite) + TypeScript + TailwindCSS |
| Go services | notifications, background jobs, realtime (SSE) |
| Database | PostgreSQL (`timestamptz` UTC) |
| Cache / broker | Redis |
| Object storage | Cloudflare R2 (hosted; separate `pm-tool-dev` bucket in local/dev) |
| Local mail | Mailpit (catch-all SMTP; Google Workspace SMTP is not wired yet) |
| Reverse proxy | Nginx |
| Orchestration | Docker Compose |

## Repository layout

```
apps/api                     Fastify API (not built yet)
apps/web                     React frontend (not built yet)
services/notification-service
services/job-service
services/realtime-service
packages/event-contract      Shared Node/Go event schema (Section 3a)
infra/                       Nginx + observability configs (later)
docker-compose.yml           Local stack skeleton
```

## Prerequisites

- Git
- Docker Desktop (or Docker Engine + Compose v2)

Node.js and Go are **not** required to start the current skeleton (Postgres, Redis, Mailpit only). Install them when we add the API and Go services.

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

4. Confirm the three default services:

   | Service | Check |
   | --- | --- |
   | Postgres | `localhost:5432` (user/password/db: `pmtool` / `pmtool` / `pmtool`) |
   | Redis | `localhost:6379` |
   | Mailpit UI | http://localhost:8025 — SMTP on `localhost:1025` |

   ```bash
   docker compose ps
   ```

Stop:

```bash
docker compose down
```

Data for Postgres and Redis lives in named Docker volumes (survives `down`; use `docker compose down -v` only if you intend to wipe local data).

## Git workflow

Two branches only for MVP:

- **`dev`** — default branch; all local work and feature commits land here.
- **`production`** — what will be deployed to the VPS later. Update it only by merging from `dev` after testing.

Do not commit directly to `production`. Do not commit `.env` files.

## What is not built yet

The Compose file includes **stubs** (Compose profiles) for the API, Go services, Nginx, PgBouncer, and the observability stack. They do not start with a plain `docker compose up -d` because those modules do not exist yet.

Not in this repo yet:

- Fastify API, React app, or Go service source
- Database schema / migrations (Section 2 — design approval required first)
- GitHub Actions CI/CD (Section 6)
- Real Cloudflare R2 or Google Workspace SMTP credentials

See [STATUS.md](STATUS.md) for progress and [PROJECT.md](PROJECT.md) for the full MVP spec.
