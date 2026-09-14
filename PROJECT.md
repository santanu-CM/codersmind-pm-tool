# Master Project Prompt — CodersMind PM Tool (MVP)
### For use with Cursor AI across the full development lifecycle

Use this document as your **project-level context** in Cursor (paste into `.cursor/rules` or a pinned `PROJECT.md` that you reference in every session). Feed relevant sections as system/context prompts per phase. Update the "Current Status" section as you progress so Cursor stays in sync with real state.

---

## 1. PROJECT OVERVIEW PROMPT

```
You are assisting in building a solo-developer MVP of "CodersMind PM Tool", 
a project management SaaS 
application (ProofHub-style). Act as a senior full-stack architect and pair 
programmer. Prioritize simplicity, maintainability, and shipping speed over 
premature optimization. Always ask before introducing a new library, pattern, 
or architectural change not already established in this document.

PRODUCT SCOPE (MVP):
- Multi-project workspace with tasks, subtasks, and task lists
- Kanban board view (drag-and-drop) and table view
- Gantt chart view (with dependencies and drag-to-reschedule)
- Proofing/annotation tool (in-browser commenting/markup on images and PDFs)
- Role-based access control (Admin, Manager, Member, Client/Viewer)
- Task comments and basic team chat/discussions per project
- File attachments (stored on Cloudflare R2)
- Time tracking per task
- Basic fixed reporting (5 report types max — see Section 5)
- Real-time notifications (in-app + email: task assigned, due date, mention, comment)
- CSV-based project data import (tasks, time logs, users — from ProofHub or 
  similar CSV exports; see Section 3e)
- Cross-entity global search across tasks, projects, and people (see Section 3f)
- Authentication: email/password + session/JWT, basic 2FA optional (stretch)

DEPLOYMENT CONTEXT:
- Multi-tenant tool used by us internally AND by external client companies 
  as separate tenants — but NOT a public self-serve SaaS product in this 
  phase: no public signup, no subscription plans, no billing/payment 
  integration, no plan-tier feature gating. Every client organization is 
  manually onboarded/provisioned by us (see Section 3d) rather than 
  signing themselves up
- Multi-tenant schema design (org_id everywhere) is required, not just 
  future-proofing, since real external companies' data must be strictly 
  isolated from each other from day one — see Section 3d for the 
  onboarding flow and mandatory tenant-isolation testing
- Target scale: must support **1,500 concurrent active users** (users 
  actively interacting — viewing/editing boards, tasks, Gantt, proofing — 
  not just idle open tabs) without perceptible lag, on a single SM-L3 VPS 
  (~2 vCPU / 8GB RAM). This number was set after an honest capacity 
  assessment of the single-VPS architecture — do not silently assume more 
  headroom than this. A larger number of idle/open-tab SSE 
  connections riding alongside the 1,500 active figure is fine and 
  expected; the 1,500 figure is specifically about active request/interaction 
  load. This is a hard, load-bearing requirement that shapes architecture 
  decisions throughout (see Section 3c below), not an afterthought for later
- Security requirement: even in a full database compromise/hijack scenario, 
  sensitive data must not be readable in plaintext — see Section 3b/7 
  updates below for the specific encryption approach

EXPLICITLY OUT OF SCOPE FOR MVP (do not build unless told otherwise):
- Subscription plans, billing, payment integration, plan-tier gating
- Custom workflow builder
- White-labeling
- Custom report builder (only fixed reports)
- Third-party integrations (Slack, QuickBooks, etc.)
- Graylog — logging goes through Loki+Grafana only for MVP

TECH STACK (fixed — do not suggest alternatives unless asked):
- Primary API backend: Node.js (Express or Fastify — pick one and stay consistent), TypeScript
- Go microservices: used specifically for notifications, background job 
  processing, and real-time features (see Section 3a below) — not for CRUD/API
- Frontend: React (Vite), TypeScript, TailwindCSS
- Database: PostgreSQL (primary datastore) — all timestamps stored in UTC 
  (see Section 3b, non-negotiable)
- Cache/session store + message broker: Redis (also used as the queue 
  between Node and Go services — see Section 3a)
- Object storage: Cloudflare R2 (S3-compatible API)
- Hosting: MilesWeb VPS (SM-L3 tier — assume ~4 vCPU / 8GB RAM class resource limits, plan accordingly)
- Observability: Prometheus (metrics), Grafana (dashboards), Loki (logs)
- Containerization: Docker + docker-compose (single-VPS orchestration, no k8s for MVP)
- Reverse proxy/TLS: Nginx or Caddy with Let's Encrypt

NON-NEGOTIABLE ENGINEERING PRINCIPLES:
1. Every API endpoint must validate input (zod or similar) before touching the DB.
2. Every DB write that changes state must be covered by a transaction where multiple tables are touched.
3. No secrets in code — all config via environment variables, documented in .env.example.
4. Every table with tenant/org-scoped data must have a foreign key + index on org_id/project_id, and every query must filter by it — no cross-tenant data leaks.
5. Passwords hashed with bcrypt/argon2 — never store plaintext or reversible encryption.
6. All file uploads validated for type/size before accepting; never trust client-provided MIME type alone.
7. Write code that is boring and readable over clever. I will be the only 
   maintainer. Follow the practical SOLID guardrails in Section 1b — 
   controller -> service -> repository layering, apply Dependency 
   Inversion where it enables real testing, and avoid abstraction that 
   doesn't earn its complexity.
8. This is an internal tool, not a customer-facing SaaS — no billing/plan-
   gating logic anywhere. Do not add it even as a "nice to have."
9. Every sensitive field must be either hashed (one-way) or encrypted 
   (application-level, key outside the DB) per the inventory in Section 7 — 
   a raw database dump must never expose plaintext sensitive data.
10. This platform serves multiple external client companies as separate 
    tenants. Cross-org data leakage is treated as a critical severity bug, 
    always. Every new endpoint touching org-scoped data must be checked 
    against the tenant-isolation test suite (Section 3d) before being 
    considered complete.
11. English-only for MVP, but every user-facing string in the frontend 
    goes through i18next's `t()` function (Section 3g) and every backend 
    error/status uses a stable code, not a hardcoded sentence, as the 
    primary contract — no exceptions, even for "just a quick label," since 
    this habit is what makes future translation cheap instead of a rewrite.
```

---

## 1b. CODE ARCHITECTURE PRINCIPLES — PRACTICAL SOLID, NOT DOGMATIC SOLID

```
Apply SOLID principles where they genuinely reduce complexity or prevent 
real bugs — not as a checklist to satisfy for its own sake. As a solo 
developer using AI-assisted coding, the bigger risk is usually 
OVER-abstraction (interfaces with one implementation, dependency-injection 
frameworks for a codebase with no tests requiring mocking, premature 
"pluggable" architecture) rather than under-abstraction. Apply each 
principle like this:

SINGLE RESPONSIBILITY:
- Each service/controller/function should do one clear thing. A task 
  controller handles HTTP concerns (parsing request, calling service, 
  formatting response) — it should NOT also contain business logic or 
  direct DB queries. Business logic lives in a service layer; DB access 
  lives in a repository/data-access layer. This 3-layer split (controller 
  -> service -> repository) is the right amount of separation for this 
  project — don't split further into unnecessary sub-layers.

OPEN/CLOSED:
- Apply this where the codebase genuinely has recurring extension points 
  — e.g. the event system (Section 3a) should make adding a new event 
  type straightforward without modifying the core publish/consume 
  plumbing, and the notification-service's delivery channels (email now, 
  push later) should be structured so adding a new channel doesn't require 
  rewriting the event-consumption logic
- Do NOT apply this preemptively everywhere — e.g. don't build a generic 
  "pluggable storage provider" abstraction over R2 just because a 
  different storage provider is theoretically possible; that's YAGNI 
  territory unless there's a concrete near-term reason

LISKOV SUBSTITUTION:
- Mostly relevant in Go's interface usage and any shared TypeScript types/
  base classes. If a function accepts an interface, any implementation 
  passed in must honor the same contract/behavior the caller expects — 
  don't create implementations that technically satisfy an interface's 
  type signature but violate its behavioral expectations (e.g. a 
  notification channel implementation that silently swallows errors when 
  the interface's contract implies errors propagate)

INTERFACE SEGREGATION:
- Keep interfaces small and specific to what a consumer actually needs, 
  rather than one large interface every implementation must fully satisfy. 
  Relevant mainly in the Go services — e.g. a `NotificationSender` 
  interface should just be `Send(...)`, not bundle unrelated concerns like 
  template rendering or retry-scheduling into the same interface

DEPENDENCY INVERSION:
- Apply this specifically where it enables real testing: e.g. the service 
  layer should depend on a repository interface (not a concrete Postgres 
  client directly) so unit tests can mock the data layer without hitting 
  a real database. This is worth the abstraction because it directly 
  enables the test coverage required in Section 3 and Section 8.
- Do NOT apply this to things that will only ever have one implementation 
  and aren't being unit-tested in isolation — e.g. don't wrap Redis or R2 
  clients behind an interface "for flexibility" if there's no concrete 
  plan to swap them and no test currently needs the abstraction

PRACTICAL GUARDRAILS (more useful day-to-day than reciting SOLID by name):
- If you're writing an interface with exactly one implementation and no 
  test needs the abstraction, stop and ask whether it's earning its 
  complexity
- If a function is doing more than one of: validate input, run business 
  logic, talk to the DB, format a response — split it
- If adding a new [event type / report type / notification channel] 
  requires touching code in 4+ unrelated files, the abstraction boundary 
  is probably in the wrong place — flag this to me rather than just 
  pushing through it
- Favor composition over inheritance throughout (especially in Go, which 
  has no classical inheritance anyway, but this applies to the TypeScript 
  code too)

When in doubt between "more SOLID" and "simpler/more readable" for this 
specific solo-maintained MVP, choose simpler — the goal is a codebase I 
can actually maintain alone, not a textbook-perfect architecture.
```

---

## 1c. BRANDING & UI DESIGN GUIDELINES

```
Application name: CodersMind PM Tool

Logo: use the SVG hosted at https://www.thecodersmind.com/assets/images/
logo.svg — pull this into the frontend asset pipeline (don't hotlink it 
in production; download and include it as a local asset, e.g. `/src/
assets/logo.svg`, so the app doesn't depend on an external site staying 
up) and use it in the app shell header/nav and the browser favicon 
(generate favicon variants from it).

BRAND COLORS:
- Primary brand color: #185ae8 (blue) — use for primary actions/buttons, 
  active states, links, key brand accents (e.g. active nav item, primary 
  CTA buttons, focus rings)
- White (#ffffff) as the primary background/base color
- Define both as CSS variables / Tailwind theme extension tokens from the 
  start (e.g. `--color-brand: #185ae8`) rather than hardcoding the hex 
  value throughout components, so the brand color is a single source of 
  truth and easy to adjust later
- These two colors alone are not enough for a full UI (need neutrals for 
  text/borders/backgrounds, and semantic colors for success/warning/error/
  info states). Build out a small supporting palette around the brand 
  blue: a neutral gray scale (for text, borders, disabled states, subtle 
  backgrounds) and standard semantic colors (green/amber/red for 
  success/warning/error, kept visually distinct from the brand blue so 
  status indicators — e.g. task priority, overdue flags — don't compete 
  visually with primary actions)
- Confirm shade variations of #185ae8 (lighter/darker tints for hover, 
  active, disabled states) as part of the initial Tailwind theme setup, 
  rather than picking these ad hoc per component

TYPOGRAPHY:
- "Slick and properly readable" — use a clean, modern sans-serif with 
  good screen legibility at small sizes (task lists, table view, dense 
  Kanban cards will have a lot of small text). Good candidates: Inter, 
  IBM Plex Sans, or Manrope — all are free, widely used in modern SaaS 
  product UI, and read well at small sizes. Propose 2-3 options with 
  visual reasoning and confirm the final choice before locking it into 
  the theme, rather than picking silently.
- Establish a clear, limited type scale (e.g. 5-6 defined sizes: 
  heading levels, body, small/caption) rather than ad hoc font sizes 
  scattered through components — this is what makes a UI feel "neat and 
  clean" rather than inconsistent
- Consistent font weight usage (e.g. regular for body, medium for 
  emphasis/labels, semibold for headings) — avoid overusing bold/heavy 
  weights, which reads as cluttered rather than clean

OVERALL UI DIRECTION — "NEAT AND CLEAN":
- Generous whitespace over dense/cramped layouts, especially given this 
  is a data-heavy PM tool (tables, boards, Gantt) where visual noise adds 
  up fast
- Consistent spacing scale (Tailwind's default spacing scale is fine — 
  use it consistently rather than arbitrary pixel values)
- Minimal, purposeful use of shadows/borders/dividers — prefer whitespace 
  and subtle borders over heavy card shadows or strong dividers 
  everywhere
- Consistent, restrained use of the brand blue — it should read as "the 
  brand color used deliberately for key actions," not applied everywhere 
  it could technically go (over-application of a single accent color 
  reads as less polished, not more)
- Before writing component code, consult the `frontend-design` skill/
  guidance available in this environment for concrete design-token and 
  styling constraints — don't rely on default/generic component styling

Confirm the supporting neutral/semantic palette and the final typeface 
choice with me before this becomes the locked design system for all 
subsequent frontend work (Section 4) — this is worth getting right early 
since retrofitting a design system across many built screens is costly.
```

---

## 1d. GIT WORKFLOW & LOCAL-FIRST DEVELOPMENT SETUP

```
Set up the repository and local development environment per this workflow:

PHASE 1 — LOCAL DEVELOPMENT (current phase):
- All development happens on a local machine first. Full stack (Node API, 
  Go services, Postgres, Redis, and — where feasible — a lightweight local 
  stand-in for Prometheus/Grafana/Loki) runs via docker-compose locally, 
  mirroring the eventual VPS setup as closely as practical, so there are no 
  surprises when we migrate to the server later
- Cloudflare R2 can be used directly even in local dev (it's a hosted 
  service, not something to mock) — just use a separate dev/test bucket 
  from production, clearly named (e.g. `pm-tool-dev`) so local testing 
  never touches real data
- Google Workspace SMTP: in local dev, either use a real (but clearly 
  test-only) sender address, or a local mail-catching tool (e.g. Mailhog/
  Mailpit in docker-compose) to avoid accidentally sending real emails 
  during development — confirm which approach before wiring up the 
  notification-service locally
- Only once the system is functionally complete, tested, and reviewed do 
  we migrate it onto the MilesWeb VPS (Section 6) — local development is 
  not a shortcut that skips the infra/security/observability work in 
  Sections 6-8, it's simply where that work is first built and validated 
  before being deployed for real

REPOSITORY & BRANCHING (GitHub, from day 1):
- Single monorepo (Node API, Go services, React frontend, infra/docker 
  configs all in one repo) unless a strong reason emerges to split it — 
  simpler for a solo developer to manage, and Cursor works well across a 
  monorepo. Confirm this structure or note if a preference for separate 
  repos per service exists.
- Two branches initially:
  - `dev` — active development branch; all local work and feature commits 
    land here first (directly or via short-lived feature branches merged 
    into `dev`, developer's choice at this stage since it's solo)
  - `production` — represents what is actually deployed on the VPS; only 
    updated by merging from `dev` once a set of changes has been tested 
    and is ready to deploy. Nothing is committed directly to `production` 
    except via a merge from `dev` (or a hotfix branch, once that pattern 
    is introduced later)
- This is intentionally a lightweight two-branch flow for MVP, not a full 
  GitFlow setup — do not introduce release branches, feature-branch-per-
  ticket conventions, or mandatory PR review gates yet. Design the repo 
  structure and CI config so that adding these later (see below) is a 
  config change, not a rearchitecture.
- .gitignore configured properly from the first commit: node_modules, 
  .env files (never commit secrets — .env.example only), Go build 
  artifacts, and any local docker volume data
- Commit early and often even in solo local development — meaningful 
  commit messages, since this history becomes useful once the workflow 
  matures into PRs/reviews later

FUTURE GROWTH PATH (do not build now, just keep the repo structure 
compatible with this so it's not a rearchitecture later):
- Additional branches (e.g. `staging`, per-feature branches) as the team 
  or complexity grows
- Pull request workflow with required checks (tests passing, lint passing) 
  before merge to `dev` or `production`
- Branch protection rules on `production` (and eventually `dev`) once 
  more than one person is contributing, or once the stakes of a bad merge 
  increase (e.g. once real client companies are onboarded per Section 3d)
- CI runs (see Section 6) are already designed around a branch-triggered 
  model so this extension is straightforward — confirm the GitHub Actions 
  workflow triggers cleanly on both `dev` (run tests only, no deploy) and 
  `production` (run tests, then deploy) pushes, since Section 6's original 
  deploy-on-push-to-main assumption needs to be updated to deploy-on-push-
  to-production instead, with dev pushes only running the test/lint suite

Set up the GitHub repo, branch structure, .gitignore, and README (with 
local setup instructions — how to get the full stack running locally via 
docker-compose) as the very first task, before any feature code is written.
```

---

## 2. DATABASE SCHEMA PROMPT (Phase 1)

```
Design a PostgreSQL schema for the MVP described above. Requirements:

- Multi-tenant via `organizations` table; all core tables reference org_id
- Tables needed (at minimum): organizations, users, org_members (role enum: 
  admin/manager/member/client), projects, project_members, task_lists, tasks, 
  subtasks (or self-referential tasks with parent_task_id), task_comments, 
  task_attachments, time_entries, notifications, audit_logs
- Use UUID primary keys
- Add created_at/updated_at (timestamptz) on every table, and deleted_at for 
  soft deletes where appropriate (tasks, projects)
- Add proper indexes for: org_id lookups, project_id lookups, assignee lookups, 
  status/board-column filtering, and due_date range queries
- Generate this as a versioned SQL migration using **Prisma** migrations 
  (locked decision — do not propose Drizzle or raw SQL migrations instead)
- Output: (1) ERD description in text, (2) migration files, (3) seed script 
  with realistic dummy data for local dev testing

Before writing migrations, show me the schema design and wait for my approval.
```

*ORM decision: **Prisma** — locked on [confirm date]. Chosen for faster dev experience and strong Cursor integration.*

---

## 3a. GO SERVICES ARCHITECTURE PROMPT (Phase 2 — parallel track)

```
Design and build a set of Go microservices, separate from the Node.js API, 
for workloads where Go outperforms Node: notifications, background job 
processing, and real-time features. Requirements:

SCOPE OF GO SERVICES (only these — do not migrate CRUD/API logic to Go):
1. Notification service — consumes events (task assigned, comment added, 
   due date approaching, mention) from a queue and delivers via email 
   (Google Workspace SMTP — see below) and in-app (see #3 below). Handles 
   retries/backoff on delivery failure.
   - Email delivery: use Google Workspace SMTP relay (smtp.gmail.com, or 
     Workspace's SMTP relay service if higher volume is needed) with 
     credentials stored as environment secrets, never in code. IMPORTANT: 
     Google Workspace SMTP has real sending limits (roughly ~2,000 
     messages/day per user account via standard SMTP, with per-second/
     per-minute throttling too) — at 1,500 concurrent active users 
     generating task-assignment/mention/due-date emails, this could 
     plausibly be hit, especially on a busy day. Design the notification 
     service to: (a) queue and rate-limit outbound sends to stay under 
     Workspace's limits rather than firing bursts, (b) support batching/
     digesting low-priority notifications (e.g. a daily digest instead of 
     one email per event) as a lever if volume becomes an issue, and 
     (c) log/alert (via Loki/Grafana) if send failures spike due to rate 
     limiting, so this is visible rather than silently dropping emails. If 
     Workspace's SMTP relay service (higher volume, requires domain/IP 
     allowlisting) is available on the account, prefer that over basic 
     smtp.gmail.com for anything beyond light volume.
2. Background job runner — scheduled/recurring jobs: due-date reminder scans, 
   report pre-aggregation, file cleanup on R2, digest emails. Use a proper 
   job scheduler library (e.g. robfig/cron) plus a durable job queue so jobs 
   survive a restart.
3. Real-time service — Server-Sent Events (SSE) server for: live Kanban 
  board updates, live Gantt updates, live proofing/annotation comments 
  (new comment/markup appearing live — not live cursor tracking, which 
  needs bidirectional transport and is out of scope for MVP), and in-app 
  notification push. SSE is one-way (server-to-client) by design, which 
  fits this use case well since all client-initiated actions (dragging a 
  Kanban card, adding a comment, etc.) already go through normal REST API 
  calls — SSE is purely for pushing state-change notifications to connected 
  clients so their UI updates live. Must support horizontal scaling later 
  (design with Redis pub/sub as the fan-out layer, even if MVP runs a 
  single instance). Browsers handle SSE reconnection automatically 
  (EventSource API), but still implement a server-side heartbeat/keep-alive 
  and confirm reverse-proxy (Nginx/Caddy) config doesn't buffer or time out 
  long-lived SSE connections.

INTEGRATION PATTERN:
- Node.js API remains the source of truth for all writes (tasks, comments, 
  time entries, etc.) and owns the Postgres schema/migrations.
- Node publishes events to Redis (Streams or Pub/Sub — prefer Streams for 
  at-least-once delivery guarantees on notifications/jobs) after a 
  successful DB write.
- Go services subscribe to these Redis streams; they do NOT write directly 
  to core business tables. If a Go service needs to persist state (e.g. 
  notification delivery status, job run history), give it its own 
  dedicated tables, clearly namespaced (e.g. `notification_deliveries`, 
  `job_runs`), owned by the Go service's own migration set.
- Go services expose their own /metrics endpoint for Prometheus and 
  structured JSON logs for Loki, same as the Node service.
- Define a shared event schema (event name, payload shape, versioning) in 
  a small shared contract file/package referenced by both Node and Go — 
  avoid silent drift between producer and consumer.

DELIVERABLES:
1. Event contract definitions (documented, versioned)
2. notification-service (Go): consumer + delivery logic + retry policy
3. job-service (Go): scheduler + durable queue + at least the due-date-
   reminder and file-cleanup jobs implemented
4. realtime-service (Go): SSE server + Redis pub/sub fan-out + 
   auth check on connection (must validate the same JWT/session as the 
   Node API, do not reinvent auth)
5. Dockerfiles for each Go service, added to docker-compose
6. Basic tests per service (event consumption, retry behavior, auth 
   rejection on invalid token)

Confirm the event contract and integration pattern with me before writing 
service code.
```

---

## 3b. TIMESTAMP & TIMEZONE POLICY (applies to every layer — non-negotiable)

```
Enforce this timestamp policy across the entire stack:

DATABASE (Postgres):
- Every timestamp column is `timestamptz`, never plain `timestamp`
- All timestamps are written and read as UTC — the application layer never 
  writes a local/offset time into the DB
- Server/container timezone is set to UTC (set in Docker config and 
  confirmed via `SHOW timezone;` on the Postgres connection)

BACKEND (Node.js & Go):
- Node: use a UTC-aware date library consistently (e.g. `date-fns` with 
  explicit UTC handling, or Luxon) — never rely on the server's local 
  Date object for anything persisted or returned over the API
- Go: use `time.Time` with UTC explicitly (`time.Now().UTC()`) for anything 
  written to the DB or emitted in events
- API responses always return ISO 8601 timestamps with explicit UTC 
  designator (e.g. `2026-09-10T14:30:00Z`) — never return an ambiguous 
  timestamp without offset/zone info

FRONTEND (React):
- Store the user's detected browser timezone (via `Intl.DateTimeFormat().
  resolvedOptions().timeZone`) at login/session start; allow override in 
  user settings for cases where browser detection is wrong (e.g. VPN)
- All display formatting converts UTC -> user's local timezone at render 
  time only, using a library like `date-fns-tz` or `Luxon` — never store 
  or transmit a converted local time back to the API
- Due dates, scheduled reminders, and Gantt chart dates: clarify whether a 
  "due date" is a date-only concept (no time-of-day) or a full timestamp — 
  decide this explicitly per field, since date-only fields need different 
  timezone handling (treat as calendar date, not instant-in-time) to avoid 
  off-by-one-day bugs across timezones
- Write at least one test that simulates a user in a timezone behind UTC 
  and one ahead of UTC to confirm due dates/timestamps render on the 
  correct calendar day

Flag any place in the code where this policy is at risk of being violated 
(e.g. a raw `new Date()` used for something that gets persisted) during 
code review.
```

---

## 3c. SCALE & CONCURRENCY ARCHITECTURE (1,500 concurrent active users — locked target on single SM-L3 VPS)

```
Design the system to comfortably support 1,500 concurrent ACTIVE users 
(actively viewing/editing boards, tasks, Gantt, proofing — issuing real 
requests, not just holding an idle connection) without perceptible lag, on 
a single SM-L3 VPS (~2 vCPU / 8GB RAM). This target was set deliberately 
after weighing the actual hardware budget — treat it as a hard constraint 
that influences every layer below, not something to retrofit later. 
Idle/open-tab SSE connections beyond this 1,500 (e.g. staff who have 
the app open but aren't actively working in it) can exceed this number 
comfortably and are not the binding constraint — the 1,500 figure is 
specifically about concurrent active interaction load. Before writing 
implementation code, produce a written architecture note covering:

CLARIFY THE NUMBER FIRST:
- The 1,500 figure is concurrent ACTIVE users (issuing requests, editing, 
  dragging Kanban cards, viewing Gantt, etc.), not total logged-in or 
  idle-connection users. For an internal PM tool, active-editing load is 
  much smaller than active-viewing load, and both are smaller than total 
  connected users — design with this realistic mix (most active users are 
  reading/viewing, a smaller subset are writing at any given moment) rather 
  than assuming 1,500 simultaneous writers, which is an unrealistic worst 
  case even at this target.

DATABASE LAYER:
- Connection pooling is mandatory at this scale — use PgBouncer in 
  transaction pooling mode in front of Postgres; the Node app and Go 
  services should connect to PgBouncer, not directly to Postgres
- Identify and index every hot-path query up front (task list by project, 
  Kanban board fetch, notification fetch) — provide EXPLAIN ANALYZE output 
  for each as part of the schema review, not as an afterthought
- Read-heavy endpoints (board view, table view, dashboards) should be 
  candidates for a read-replica later if a single SM-L3 Postgres instance 
  becomes the bottleneck — flag this explicitly rather than silently 
  assuming vertical scaling is enough; note in the architecture doc what 
  the upgrade path looks like (read replica, or moving Postgres off the 
  app VPS onto dedicated DB hosting) if load testing shows it's needed
- Avoid N+1 queries anywhere in the API — every list endpoint must be 
  reviewed for this specifically given the concurrency target

CACHING LAYER (Redis):
- Cache expensive/frequently-read data: org membership + permission checks 
  (short TTL, invalidate on role change), project/task list responses for 
  board views (short TTL, invalidate on write), dashboard/report data 
  (can tolerate slightly stale — cache 1-5 min)
- Redis also serves as the pub/sub fan-out for the realtime-service (see 
  Section 3a) — size Redis memory with both caching AND pub/sub load in 
  mind, don't undersize it

REAL-TIME / SSE LAYER:
- This is the layer most directly stressed by the concurrent active user 
  target — a single-process SSE server holding many long-lived open HTTP 
  connections needs explicit capacity planning (file descriptor limits, 
  memory per connection — SSE connections are generally lighter than full 
  WebSocket connections since it's plain HTTP, and Go's goroutine-per-
  connection model handles this well, but still needs tuning)
- Design realtime-service to be horizontally scalable from day one even if 
  MVP runs one instance: connections should not need to be sticky to a 
  specific instance for correctness (use Redis pub/sub so any instance can 
  broadcast an event to any connected client), so adding a second instance 
  later is a config change, not a rearchitecture
- Set and document OS-level and container-level limits (ulimit -n, 
  container file descriptor limits) needed to hold this many connections
- Confirm Nginx/Caddy reverse-proxy config does not buffer SSE responses 
  (e.g. `proxy_buffering off` on the SSE route in Nginx) — buffered SSE 
  breaks real-time delivery entirely, this is a common and easy-to-miss 
  misconfiguration

APPLICATION LAYER:
- Node.js API: stateless by design (no in-memory session state — sessions/
  auth state live in Redis/JWT) so it can run multiple instances behind 
  Nginx load balancing if a single instance becomes CPU-bound; confirm 
  whether SM-L3 has the headroom to run 2+ Node instances or whether this 
  is a future scaling step
- Go services: already well-suited to high concurrency by default (goroutines), 
  but still apply backpressure/rate limiting on the job queue so a burst 
  doesn't overwhelm downstream email/notification providers

LOAD TESTING (do this before declaring the architecture "done"):
- Use k6 or similar to simulate realistic concurrent active load matching 
  the clarified definition above (mix of idle SSE connections + a 
  realistic active-interaction percentage building toward 1,500 active 
  users), not just raw HTTP hammering
- Test the actual bottleneck layers first: Postgres connection pool 
  saturation and query latency under load, Kanban/board/Gantt fetch 
  latency, and SSE broadcast latency to connected clients
- Report results against the actual SM-L3 VPS spec and confirm whether the 
  1,500 concurrent active user target is met with acceptable latency 
  (define "no lag" concretely — e.g. p95 API response under 300ms, p95 
  board load under 1s). If load testing shows the target isn't met on this 
  hardware, report the actual number achieved and what upgrade path 
  (bigger single VPS vs. splitting Postgres/app onto separate hosts) would 
  close the gap — do not guess, test and report actual numbers.

Produce this architecture note and load test plan before writing 
implementation code for Section 3c concerns.
```

---

## 3d. ORGANIZATION ONBOARDING — EXTERNAL CLIENT COMPANIES (admin-provisioned, no self-serve signup)

```
Design and build the org onboarding flow for MVP. Context: this tool will 
be used by multiple EXTERNAL CLIENT COMPANIES, not just internal teams. 
There is no public "sign up your company" page and no self-serve signup — 
onboarding is manually provisioned by us (the platform operator) — but 
because tenants are separate client companies rather than internal 
departments, STRICT DATA ISOLATION between organizations is a hard 
security requirement, not a nice-to-have. A bug that leaks Client A's 
tasks/files/comments to Client B is a critical incident, not a minor bug.

ROLES:
- `platform_super_admin` — a role that exists OUTSIDE the org-scoped role 
  system (admin/manager/member/client-viewer). Only platform_super_admins 
  (us — the tool operator) can create new organizations and their first 
  org-level Admin. This role must NOT be assignable by any org-level Admin — 
  it is provisioned directly in the database/internal tooling only, never 
  via any in-app UI a client-side user could reach.
- Org-level Admin (per client company) — once created, manages their own 
  org's users/projects independently; cannot see or affect any other org.

PLATFORM SUPER-ADMIN SUPPORT ACCESS (decided — not full bypass, not zero 
access either):
- platform_super_admin does NOT get unrestricted read/write access to 
  every org by default. Instead, implement a distinct, explicit support-
  access path: e.g. a header/flag like `X-Support-Access: true` or a 
  separate `requireSupportAccess` guard that, when used by a 
  platform_super_admin, permits READ-ONLY access to a specified org's data 
  (not write access — support access must never allow modifying a client 
  org's data).
- Every single use of support access MUST be written to `audit_logs` with 
  a distinct action type (e.g. `support_access.org_viewed`) including 
  which org_id was accessed and by which platform_super_admin — no 
  exceptions, this is what makes the access acceptable from a client-trust 
  standpoint.
- This is separate from and does not replace `requireOrgContext`'s 
  existing behavior for normal org-scoped routes — regular org endpoints 
  stay exactly as strict as already built (super-admin is not a member, 
  not a bypass). Support access is a deliberately separate, narrower, 
  read-only, audit-logged path — do not weaken the existing guard to add 
  this.
- Confirm the exact mechanism (custom guard vs. separate read-only 
  support endpoints) with me before implementing.

ONBOARDING FLOW (MVP — manual/semi-manual is fine, does not need to be 
a polished self-serve wizard):
1. Platform super-admin creates the organization record via an internal-
   only admin panel (or an authenticated internal API endpoint / seed 
   script — a full UI for this is not required for MVP, but it must not 
   be reachable by non-super-admin users under any circumstance)
2. Platform super-admin creates the first Admin user for that org and 
   triggers an invite email with a secure, single-use, time-limited 
   (e.g. 48-72hr expiry) setup link
3. Client's Admin clicks the link, sets their password, lands directly in 
   their org's (and only their org's) workspace
4. Client's Admin invites their own team members via an in-app "Invite 
   user" flow — email + role (Manager/Member/Client-Viewer) — same 
   invite-link mechanism as step 2, scoped to their org_id only
5. Invited users accept, set password, land in the org workspace

REQUIRED DATA MODEL ADDITIONS:
- `invites` table: id, org_id, email, role, token (hashed, not stored 
  plaintext), expires_at, status (pending/accepted/expired/revoked), 
  invited_by_user_id, created_at
- `platform_super_admins` — either a separate table or a boolean/role flag 
  on the users table that is NEVER exposed or settable through any 
  org-scoped API endpoint
- Every org-scoped table must already have org_id (per Section 1's schema 
  principles) — for this section, specifically re-verify that org creation 
  and user-to-org binding cannot be manipulated by a client-side request 
  (e.g. a malicious org_id in a request body must never let a user attach 
  themselves to a different org)

ISOLATION TESTING (mandatory before this is considered done):
- Write explicit tests that attempt cross-org access and confirm they are 
  rejected: e.g. Org A's Admin trying to fetch Org B's project by ID, 
  guessing/enumerating another org's task IDs, an invite token from Org A 
  being used to join Org B, a JWT from one org being replayed against 
  another org's resource
- Confirm file storage isolation too — R2 object keys/paths must be 
  namespaced by org_id, and presigned URLs must not be guessable/reusable 
  across orgs
- This is a good candidate for an automated test suite specifically named 
  something like `tenant-isolation.test.ts` that runs on every CI build, 
  not a one-time manual check

WHAT TO SKIP FOR MVP (defer, don't build now):
- Self-serve "start your free trial" / public signup page
- Org-level branding/white-labeling per client
- Per-org billing or usage limits
- A polished super-admin UI beyond what's needed to actually onboard a 
  handful of client companies manually

Confirm the invite token security approach (hashed at rest, single-use, 
short expiry) and the isolation test plan with me before implementing.
```

---

## 3e. PROJECT DATA IMPORT — CSV-BASED (from ProofHub or similar tools)

```
Build a CSV-based import pipeline that lets each client org's Admin bring 
in existing project data from ProofHub (or similar tools that export to 
CSV). There is no live API integration with ProofHub for this — ProofHub 
does not expose a general-purpose export/import API, only CSV export from 
its UI — so this is a manual-export-then-upload flow, not an automated 
pull. Scope this specifically to what ProofHub's CSV export actually 
contains: tasks with assignee, labels, start/due dates, stage/status, 
time log entries, and custom fields; plus a separate CSV for users. File 
attachments, threaded comments/discussions, proofing annotations, and 
Gantt dependency links are NOT recoverable from CSV export and are 
explicitly out of scope for this importer — do not imply otherwise in the 
UI copy.

IMPORT FLOW:
1. Org Admin goes to an "Import data" section (org-scoped, admin-only — 
   enforce the same org_id scoping as everything else; an Admin must only 
   ever be able to import INTO their own org, never another)
2. Admin uploads a CSV (tasks) and optionally a second CSV (users) — 
   accept common CSV export shapes but validate structure before 
   proceeding; reject with a clear error if required columns are missing
3. Parse and show a PREVIEW screen before committing anything:
   - Column mapping UI — auto-detect obvious matches (e.g. "Assignee" -> 
     assignee field, "Due Date" -> due_date, "Stage" -> status/board 
     column) but let the Admin confirm or remap manually, since export 
     formats can vary
   - Row-level validation preview: flag rows with unparseable dates, 
     unknown assignees (not yet a user in this org), or other issues 
     BEFORE import runs, not after
   - User matching: if an assignee/user in the CSV doesn't exist in the 
     org yet, let the Admin choose per-user: auto-invite them (creates a 
     pending invite per Section 3d's invite flow) or skip/reassign to 
     someone else
4. On confirm, run the import as a BACKGROUND JOB via the Go job-service 
   (Section 3a) — do not run large imports synchronously in the request/
   response cycle; large CSVs must not time out or block the Admin's 
   browser
5. Show import progress and a final IMPORT REPORT: counts of tasks 
   created, time entries created, users invited, and a clear list of 
   skipped/failed rows with the specific reason for each (never silently 
   drop rows)
6. Imported tasks/time entries are tagged with an `imported_from` / 
   `import_batch_id` reference so they're identifiable and, ideally, an 
   import batch can be rolled back/deleted as a group if the Admin made a 
   mistake (nice-to-have for MVP, not strictly required — confirm 
   feasibility given time budget)

DATA MODEL ADDITIONS:
- `import_batches` table: id, org_id, uploaded_by_user_id, source (e.g. 
  'proofhub_csv'), status (pending/processing/completed/failed), 
  file_reference (R2 path to the original upload, org-scoped), 
  summary (JSON: counts), created_at
- `import_batch_rows` (or similar) table for row-level results: batch_id, 
  row_number, status (imported/skipped/failed), reason, raw_row_data (JSON)
- Add `import_batch_id` (nullable FK) to `tasks` and `time_entries` so 
  imported records are traceable

TIMESTAMP HANDLING ON IMPORT:
- ProofHub CSV dates will be in whatever timezone/format the exporting 
  user's ProofHub account used, likely date-only (no time-of-day) for 
  due dates — per the UTC policy in Section 3b, treat imported due dates 
  as calendar dates (not instant-in-time) and do not silently apply a UTC 
  time-of-day conversion that could shift the date by one day for users 
  in non-UTC timezones. Confirm with me how to handle ambiguous/malformed 
  date formats in the CSV (e.g. reject the row vs. best-effort parse) 
  before implementing.

SECURITY:
- Uploaded CSVs may contain org-sensitive data — store the raw upload in 
  R2 under an org-scoped path, apply the same tenant-isolation rules as 
  everywhere else (Section 3d), and delete/expire raw upload files after 
  a reasonable retention window post-import (confirm retention period 
  with me)
- Validate file type/size before parsing; treat CSV content as untrusted 
  input (no formula/CSV injection into any downstream system — sanitize 
  cell values, especially anything starting with =, +, -, @ if this data 
  is ever re-exported to CSV/Excel later)

Confirm the column-mapping approach, retention window, and rollback 
scope with me before implementing.
```

---

## 3f. CROSS-ENTITY GLOBAL SEARCH (PostgreSQL full-text search — no separate search service)

```
Build a global search feature across tasks, projects, and people, similar 
to ProofHub's advanced search, using PostgreSQL's built-in full-text 
search. Do NOT introduce a separate search service (e.g. Solr, 
Elasticsearch) for MVP — at this scale (org-scoped data, 1,500 concurrent 
active users) a dedicated search service adds significant memory/ops 
overhead for no real benefit, and Postgres full-text search is well within 
its comfortable performance range here.

SCOPE:
- Search across: task titles + descriptions, project names, and people 
  (name/email) — matching ProofHub's "tasks, projects, people, and files" 
  scope minus file-content search (out of scope for MVP — searching 
  filenames is fine, searching file contents/OCR is not)
- Results always scoped to organizations the requesting user belongs to — 
  reuse the exact same org_id filtering as every other query (Section 1's 
  schema principles); this is a tenant-isolation-sensitive feature, treat 
  it with the same care as Section 3d's isolation testing
- Support an optional scope toggle: search everywhere (within the user's 
  org) vs. search within the current project only
- Support quick task-ID lookup (e.g. typing "#123" jumps straight to that 
  task) as a fast-path alongside keyword search

IMPLEMENTATION:
- Add a `tsvector` column (or generated column) on tasks (title + 
  description weighted, e.g. title higher weight via setweight()), 
  projects (name), and users (name + email) — or a single unified 
  `search_index` table if a combined ranked result list across entity 
  types is easier to reason about; propose whichever structure makes 
  cross-entity ranking cleanest and confirm with me
- Create GIN indexes on the tsvector column(s) for fast lookup
- Add the `pg_trgm` extension and a trigram index on the same fields for 
  fuzzy/typo-tolerant matching and partial-word/prefix search (ProofHub 
  users will expect this to work even with a typo or partial name)
- Keep the tsvector column in sync automatically via a Postgres trigger or 
  a generated column, not manual application-level updates that can drift 
  out of sync with the source data
- Single search endpoint: `GET /api/v1/search?q=...&scope=org|project&project_id=...` 
  returning a ranked, grouped-by-type result set (tasks, projects, people) 
  with a reasonable result cap per type (e.g. top 5-10 per category, with 
  a "see all results" option for the top category if the query is 
  task-heavy)
- Rate-limit the search endpoint like any other endpoint — global search 
  is an easy target for abuse/scraping if not limited

FRONTEND:
- Top-nav search bar/icon, similar to ProofHub's — debounce input (e.g. 
  250-300ms) before firing the search request, don't fire on every 
  keystroke
- Results grouped by entity type (Tasks / Projects / People) with clear 
  visual separation; clicking a result navigates directly to that item
- Handle empty-state and loading-state clearly

FUTURE (do not build now, just note as a documented upgrade path):
- If search volume/complexity outgrows Postgres full-text search later 
  (e.g. need for instant-as-you-type UX, more advanced relevance tuning, 
  or file-content search), the next step would be Meilisearch or Typesense 
  — both lightweight, low-ops alternatives — rather than Solr or 
  Elasticsearch, which are unnecessarily heavy for this tool's scale even 
  at growth stage.

Confirm the tsvector structure (per-table columns vs. unified search 
table) and result-ranking approach with me before implementing.
```

---

## 3g. INTERNATIONALIZATION (i18n) — ENGLISH-ONLY MVP, BUILT TO EXTEND EASILY

```
Build the MVP as English-only, but structure the code from day one so that 
adding additional languages later is a translation/config task, not a 
rearchitecture. Do not implement any language other than English now, and 
do not build a language switcher UI yet — just avoid the common mistakes 
that make retrofitting i18n painful.

FRONTEND (React):
- Use `react-i18next` (or `i18next` + `react-i18next`) from the start, 
  even with only one locale file (`en.json`). Every user-facing string 
  goes through the translation function (`t('key')`) rather than being 
  hardcoded inline in JSX — this is the single most important habit to 
  enforce, since retrofitting this after hundreds of components exist is 
  the painful part, not adding a second language file later
- Organize translation keys by feature/namespace (e.g. `tasks.json`, 
  `auth.json`, `reports.json`) rather than one giant flat file, so it 
  stays manageable as the app grows
- Never concatenate translated string fragments to build a sentence (e.g. 
  `t('assigned') + ' ' + userName + ' ' + t('to_task')`) — this breaks in 
  languages with different word order/grammar. Use i18next's interpolation 
  instead: `t('task.assignedTo', { user: userName })` with the full 
  sentence template living in the translation file
- Pluralization: use i18next's built-in plural handling (`t('key', { 
  count: n })`) from the start rather than manual if/else on count, since 
  plural rules vary significantly across languages
- Number/currency formatting: use `Intl.NumberFormat` (locale-aware) 
  rather than manual string formatting, even though only 'en-US' or 
  similar is used for now
- Dates: already covered by Section 3b's UTC/timezone policy — extend that 
  to use `Intl.DateTimeFormat` or Luxon's locale-aware formatting so date 
  display is locale-ready, not just timezone-ready

BACKEND (Node.js & Go):
- API responses should NOT hardcode user-facing English sentences as the 
  sole representation of errors/statuses. Return a stable error/status 
  CODE (e.g. `TASK_NOT_FOUND`, `INVALID_DUE_DATE`) alongside a default 
  English message for convenience/logging, and let the frontend map codes 
  to translated strings via its own i18n files. This decouples backend 
  logic from any specific language and avoids ever needing to translate 
  backend code later.
- Email templates (sent by the Go notification-service): structure these 
  as templates with the English copy separated from the sending logic 
  (e.g. a templates/ directory or a simple template engine), not inlined 
  as string-building in the send function — this makes swapping in a 
  translated template later straightforward, and is also just better 
  practice regardless of i18n
- Audit logs and internal-only strings (e.g. system logs to Loki) do NOT 
  need i18n treatment — only user-facing content does. Don't over-engineer 
  this; internal logs stay in English/plain technical text always
- No database schema changes needed for MVP — user-generated content 
  (task titles, comments, etc.) is stored as-is regardless of language and 
  doesn't need translation infrastructure; i18n here is purely about the 
  application's own UI chrome/labels/system messages, not translating 
  each org's actual work content

WHAT TO SKIP FOR MVP:
- No language switcher UI
- No actual translation files beyond English
- No per-user or per-org language preference field in the schema (easy to 
  add later — a single `locale` column on `users` when needed — don't 
  build it prematurely)
- No RTL (right-to-left) layout support — flag this as a separate, 
  larger effort if a future language requires it (e.g. Arabic, Hebrew), 
  since RTL affects CSS/layout structure more than string translation does

Confirm the react-i18next namespace structure and the backend error-code 
convention with me before implementing, since retrofitting either later 
is the expensive part — everything else (adding actual translation files) 
is comparatively cheap once this foundation is in place.
```

---

## 3. BACKEND API PROMPT (Phase 2)

```
Build the backend REST API per the approved schema. Conventions:

- Route structure: /api/v1/{resource}
- Auth middleware: verify JWT, attach req.user and req.orgId, reject if 
  org_id mismatch on any resource access
- Standard response envelope: { success, data, error } 
- Standard error handling middleware — never leak stack traces in production 
  responses; log full errors to Loki via structured JSON logs
- Pagination on all list endpoints (cursor or offset — pick one, document it)
- Rate limiting on auth endpoints (login, register, password reset)
- Write an OpenAPI/Swagger spec alongside the implementation, kept in sync

Build in this order, one module at a time, with tests before moving to the next:
1. Auth (register, login, refresh, logout, password reset) — note: no 
   public "register a new org" endpoint; user registration only happens 
   via invite acceptance (see Section 3d)
2. Organizations + members + roles/permissions middleware, plus the 
   platform_super_admin-only org-creation and invite endpoints from 
   Section 3d, and the invite-acceptance flow
3. Projects + project members
4. Tasks + subtasks + task lists (CRUD + status/column updates + reordering)
5. Comments
6. File attachments (R2 presigned upload URLs — never proxy large files 
   through the Node server)
7. Time tracking (start/stop timer + manual entry)
8. Gantt data endpoints (task start/end/duration, dependency links, reorder/
   reschedule updates)
9. Proofing/annotation endpoints (attach markup/pin-comments to a specific 
   file version, coordinate-based comment anchoring, approval status per file)
10. Event publishing — after every relevant write (task assigned, comment 
    added, due date set, mention, file uploaded for proofing), publish an 
    event to the Redis stream per the contract defined in Section 3a; do 
    NOT send emails or push notifications directly from Node — that's the 
    Go notification service's job
11. Reporting endpoints (fixed queries — see Section 5)
12. Audit log writer (middleware that logs who did what, when, on which 
    resource, with timestamps per the UTC policy in Section 3b)

For each module: write the migration (if new), the service layer, the 
controller/route, input validation schema, and a Jest/Vitest test file 
covering happy path + at least 2 edge cases + 1 permission-denied case. 
Do not proceed to the next module until I confirm this one works.
```

---

## 4. FRONTEND PROMPT (Phase 3)

```
Build the React frontend per the approved API. Conventions:

- Vite + TypeScript + TailwindCSS, React Router for routing
- State/data-fetching: TanStack Query (React Query) for all API calls — 
  no manual useEffect fetch chains
- Form handling: react-hook-form + zod resolver matching backend validation
- Component structure: feature-folder pattern (features/tasks, features/auth, 
  features/projects), not type-folder pattern
- Use @dnd-kit for the Kanban drag-and-drop — do not build custom DnD logic
- Global state kept minimal — auth/session state via context, everything 
  else via React Query cache
- Responsive down to tablet width minimum; mobile-friendly is a bonus, not a requirement for MVP

Build in this order:
0. Design system setup — Tailwind theme configured with the CodersMind 
   brand tokens from Section 1c (colors, type scale, spacing), logo 
   asset added, favicon generated. Do this before any screens, since it's 
   the foundation every subsequent component builds on.
1. Auth pages (login, register, forgot password) + protected route wrapper
2. App shell (nav, org/project switcher, layout, global search bar per 
   Section 3f) — wire up react-i18next here at the start per Section 3g, 
   so every subsequent screen is built using `t()` from day one instead 
   of retrofitted later
3. Project list + create/edit project
4. Task list/table view (sortable, filterable by status/assignee/due date)
5. Kanban board view (drag between columns, updates backend on drop)
6. Gantt chart view — evaluate a proven library first (e.g. `dhtmlx-gantt`, 
   `frappe-gantt`, or `svar-gantt`) rather than building the rendering/drag-
   resize logic from scratch; wire dependencies and reschedule actions to 
   the backend endpoints from Section 3
7. Proofing/annotation view — canvas or overlay-based markup on images/
   PDFs, pin-style comments anchored to coordinates, version switcher, 
   approve/reject action; this is genuinely one of the more complex UI 
   pieces, budget real time for it and consider a library base (e.g. 
   `react-image-annotation`, `pdf.js` + custom overlay for PDFs) rather 
   than freehand canvas drawing from zero
8. Task detail panel/modal (comments, attachments, time tracking, assignee, 
   due date, subtasks)
9. Real-time integration — connect to the Go realtime-service (SSE, via 
   the browser's EventSource API) for live Kanban/Gantt updates, live 
   proofing comments, and in-app notification push; reconcile with React 
   Query cache on incoming events rather than fully re-fetching. 
   IMPORTANT: the SSE connection uses a short-lived (2-minute) ticket 
   obtained via POST /api/v1/realtime/ticket, NOT the long-lived access 
   JWT (decided during realtime-service build — see DECISIONS.md). 
   Native EventSource's automatic reconnect will NOT work once the ticket 
   expires, since it just retries the same now-dead ticket in the URL and 
   gets stuck in a 401 loop. The frontend MUST handle this explicitly: on 
   an EventSource error/close, request a fresh ticket via that endpoint, 
   then open a brand-new EventSource with the new ticket — do not rely on 
   the browser's built-in reconnect behavior for this service. Same rule is 
   documented in `services/realtime-service/README.md`.
10. Basic dashboard (fixed report widgets from Section 5)
11. Notifications dropdown (fed by both the real-time stream and a fallback 
    fetch-on-load for missed events)
12. Import data wizard (org-admin only) — upload, column-mapping preview, 
    validation preview, progress tracking, and the import report screen 
    per Section 3e

All displayed timestamps/due dates must go through the UTC -> local 
conversion described in Section 3b — never render a raw API timestamp 
without conversion.

For each screen: build the component, wire it to the real API (no mock data 
once backend endpoint exists), and note any loading/error/empty states handled.
```

---

## 5. FIXED REPORTING SCOPE (lock this down early — reporting scope creep kills MVP timelines)

```
Build exactly these 5 reports, no report builder:
1. Task completion rate per project (completed vs total, last 30 days)
2. Overdue tasks (list, grouped by assignee)
3. Time logged per project (sum of time_entries, current billing period)
4. Time logged per user (sum of time_entries, current billing period)
5. Tasks by status (count per Kanban column, per project)

Each report = one backend endpoint with a fixed SQL query (indexed properly) 
+ one frontend chart/table component. No dynamic query builder.
```

---

## 6. INFRASTRUCTURE & DEPLOYMENT PROMPT (Phase 4)

```
Set up deployment for MilesWeb VPS SM-L3 running Docker. Requirements:

- docker-compose.yml with services: app (node backend), notification-service 
  (Go), job-service (Go), realtime-service (Go), web (nginx serving React 
  build + reverse-proxying /api to backend and /events to the realtime 
  service's SSE endpoint, with proxy_buffering off on that route), 
  postgres, redis, prometheus, grafana, loki, promtail
- Set TZ=UTC explicitly on every container (postgres, app, all Go services) 
  so there's no ambiguity between host/VPS local time and application time — 
  do not rely on the VPS host's default timezone
- SM-L3 resource budget: with 3 extra Go services plus the observability 
  stack now running alongside Node/Postgres/Redis, review memory/CPU limits 
  per container in docker-compose (`mem_limit`/`cpus`) so nothing starves 
  Postgres; flag if SM-L3 looks tight once everything is running and a 
  tier upgrade may be needed before launch
- Nginx/Caddy config with TLS via Let's Encrypt, HTTP->HTTPS redirect, 
  security headers (HSTS, CSP, X-Frame-Options, X-Content-Type-Options)
- Postgres: configure connection pooling via PgBouncer if connections 
  exceed ~20 concurrent; otherwise Node's pg pool is enough for MVP scale
- Redis: used for session store + hot-path caching (e.g., org membership/
  permission checks) with sensible TTLs
- Cloudflare R2: bucket setup, CORS config for direct browser uploads via 
  presigned URLs, lifecycle rules if needed
- Prometheus scrape configs for Node app metrics (expose /metrics via 
  prom-client) and Postgres exporter
- Grafana: import/build 3 starter dashboards — API latency/error rate, 
  Postgres health, system resources (CPU/RAM/disk on the VPS)
- Loki + Promtail: ship application logs (structured JSON) and Nginx access 
  logs
- CI/CD: GitHub Actions workflow per the branch model in Section 1b — 
  on push/PR to `dev`: run tests + lint only, no deploy. On push to 
  `production` (i.e. after merging tested `dev` changes): run tests, 
  build Docker images, SSH deploy to the VPS, run migrations, restart 
  containers with zero/minimal downtime (or accept brief downtime for 
  MVP — confirm). Note that during the local-development phase (before 
  the VPS is provisioned), the `production` deploy step won't have a 
  target yet — build the workflow now but confirm with me when it's safe 
  to enable the actual deploy step.

Give me the full docker-compose.yml, all config files, and the GitHub 
Actions workflow. Explain any resource limits I should set given SM-L3 
tier constraints so the observability stack doesn't starve the app itself.
```

---

## 7. SECURITY HARDENING PROMPT (Phase 5)

```
Run a security pass over the existing codebase and infra config. Check for 
and fix:
- Missing input validation or SQL injection risk on any raw query
- Missing authorization checks on any endpoint (every endpoint must verify 
  the requesting user has access to the org/project/resource, not just 
  that they're logged in)
- Sensitive data in logs (ensure passwords, tokens, PII are redacted before 
  logging to Loki)
- CORS config — restrict to known frontend origin(s) only
- Rate limiting on all auth and write-heavy endpoints
- Dependency audit (npm audit + go equivalent) and flag any high/critical 
  vulnerabilities
- Ensure R2 bucket is not publicly writable, presigned URLs are short-lived 
  and scoped
- Ensure Postgres is not exposed on a public port — only reachable within 
  the Docker network
- Encryption in transit confirmed everywhere (TLS on all external endpoints, 
  including the SSE connection (plain https://, not ws:// — SSE runs over 
  standard HTTP/HTTPS, no separate protocol needed)

DATABASE-COMPROMISE-RESISTANT ENCRYPTION (hard requirement — a stolen DB 
dump or PgBouncer/Postgres credential leak must not expose sensitive data):
- Passwords: bcrypt or argon2id hashing only, never reversible, with a 
  strong work factor appropriate for the VPS's CPU budget (benchmark this — 
  too high a cost factor at 1,500 concurrent active users logging in around 
  the same time (e.g. start of a workday) could itself become a 
  bottleneck; find the right balance and document the chosen parameters)
- PII and sensitive fields (e.g. email — if treated as sensitive per your 
  policy, personal notes/comments if they may contain sensitive info, any 
  auth tokens/refresh tokens, 2FA secrets): use application-level field 
  encryption (AES-256-GCM) with keys managed OUTSIDE the database — e.g. 
  via environment-injected secrets or a dedicated secrets manager, never 
  stored alongside the encrypted data itself. A raw Postgres dump alone 
  must not be decryptable.
- Define a clear inventory: which fields are hashed (one-way, e.g. 
  passwords), which are encrypted (reversible, e.g. tokens/PII that the 
  app needs to read back), and which are left as plaintext (non-sensitive 
  operational data like task titles/status) — do not blanket-encrypt 
  everything, as it will hurt query performance and isn't necessary for 
  non-sensitive fields; produce this inventory as a table for my review 
  before implementing
- Key management: document where the encryption key(s) live, how they're 
  rotated, and confirm they are never committed to the repo or baked into 
  a Docker image layer
- Audit logs themselves must not leak sensitive field values — log that a 
  field changed, not necessarily its new/old value, for sensitive fields
- Backups: if/when DB backups are implemented, confirm backups are 
  encrypted at rest too, not just the live database

Produce a checklist of findings with severity (critical/high/medium/low) 
and fix each critical/high item before moving on. Also produce the field 
encryption inventory table described above as a standalone deliverable.
```

---

## 8. TESTING & QA PROMPT (Phase 6)

```
Before calling MVP "done," verify:
- Backend: all modules have test coverage for auth/permission edge cases 
  at minimum (not chasing 100% coverage, but no permission bypass paths 
  untested)
- Frontend: smoke test critical flows with Playwright — signup/login, 
  create project, create task, drag task across Kanban columns, log time, 
  view a report
- Load check: run a basic load test (k6 or autocannon) against the API 
  to confirm it handles expected concurrent MVP-launch traffic on the 
  SM-L3 VPS without falling over
- Manual pass: full user journey as an Admin, then as a Member, then as a 
  Client/Viewer role, confirming permission boundaries hold in the UI too, 
  not just the API

List every gap found and fix critical ones before launch.
```

---

## 9. HOW TO USE THIS WITH CURSOR

1. Save this whole file as `PROJECT.md` at your repo root, and also as `.cursor/rules/project-context.mdc` (or `.cursorrules` depending on your Cursor version) so it's always in context.
2. Work phase-by-phase — don't paste Section 3+4+6 all at once and ask Cursor to "build it all." Feed one section at a time, confirm output, commit, then move to the next.
3. Keep a `STATUS.md` alongside this file that you update after each session: what's built, what's tested, what's pending. Paste its current content into Cursor at the start of each new session so it doesn't lose context between sessions.
4. When Cursor drifts from the stack/conventions above, paste back the relevant constraint paragraph — it's easy for AI-assisted coding to quietly introduce a new pattern or library if not re-anchored.

---

## 10. STATUS TRACKER TEMPLATE (copy into a separate STATUS.md, update as you go)

```
## Current Status — [date]

### Done
- [ ] GitHub repo created, dev + production branches, .gitignore, README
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
- 

### Blocked / open questions
- 

### Next up
-
- 
```
