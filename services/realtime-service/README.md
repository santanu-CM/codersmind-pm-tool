# realtime-service

SSE server for org-scoped live events (Section 3a).

## Security

- Explicit allow-list: `task_assigned`, `task_updated`, `comment_added`, `due_date_reminder`, `discussion_message_added`, `discussion_notify`, `proof_annotation_changed`, `proof_file_uploaded`, `discussion_proof_annotation_changed`, `discussion_proof_file_uploaded` (see `internal/policy/policy.go`).
- `NEVER_BROADCAST_TO_REALTIME` is loaded from `packages/event-contract/never-broadcast.json` (today: `password_reset_requested`, `invite_created`). The process exits on startup if the allow-list overlaps that file.
- Tenants: after filtering, events go to Redis pub/sub `pm.realtime.org.{orgId}`.
  A connection only subscribes to the `orgId` on its SSE ticket. Personal events
  (`task_assigned`, `due_date_reminder`) are delivered only to the connection
  whose ticket `sub` matches `payload.assigneeUserId` — org-wide board events
  (`task_updated`, `comment_added`) still reach every connection in the org.
  Because of that, org-wide events must carry ids only (no titles or other
  content): a member or client who is not on the project also receives them.
  `task_updated` no longer includes `title`. Project-scoped delivery is an
  open design item.
- `JWT_SECRET` has no code default and must match the API. With
  `APP_ENV=production` the placeholder values and secrets shorter than 32
  characters are rejected at startup.

## Auth / EventSource

1. `POST /api/v1/realtime/ticket` with the API access JWT and org context (`X-Org-Id` or single-org JWT `orgId`).
2. Connect: `GET /events?ticket=<sse-jwt>` (2-minute `typ=sse` token, same `JWT_SECRET`).

**Frontend (Section 4): do not rely on native EventSource reconnect.** The browser retries the same URL; after 2 minutes that ticket is dead and reconnect loops on 401. On `error`/`close`, call `POST /api/v1/realtime/ticket` again and open a **new** `EventSource`. See PROJECT.md Section 4 step 9.

## Section 6 TODO

Nginx (or Caddy) must set `proxy_buffering off` on the `/events` route. Do not add that config until Section 6.

## Verify

```powershell
docker compose --profile go up -d --build realtime-service
```

Metrics: http://localhost:8083/metrics
