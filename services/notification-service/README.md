# notification-service (minimal)

Consumes `pm.events` (Redis Streams consumer group `notification-service`) and emails:

- `password_reset_requested`
- `invite_created`
- `task_assigned`
- `due_date_reminder`

Unknown events are skipped. Tokens are used only to build email links and are never logged.

## SMTP daily soft limit

Outbound sends are counted per **UTC calendar day** in Redis
(`pm.notification.smtp.sent:YYYY-MM-DD`). Config:

| Env | Default | Meaning |
| --- | --- | --- |
| `SMTP_DAILY_LIMIT` | `1800` | Soft ceiling (headroom under Workspace ~2,000/day) |

Behavior:

1. Before each SMTP attempt, read today's count.
2. At **80% of the limit** (e.g. 1,440 of 1,800): one structured **WARN**
   `smtp_daily_limit_approaching` per UTC day (Redis `SET NX` on
   `pm.notification.smtp.warned:YYYY-MM-DD`).
3. At or above the limit: **do not send**; structured **ERROR**
   `smtp_daily_limit_reached`; event is ACKed (not retried); metric
   `notification_emails_deferred_limit_total` increments.
4. After a successful SMTP accept, `INCR` the daily key (`EXPIRE` ~48h).

Also on `/metrics`: `notification_emails_sent_today`,
`notification_smtp_daily_limit`, `notification_emails_deferred_limit_total`.

This is visibility + hard-stop, not digests or per-second throttling. Redis
read failures fail open (still attempt SMTP) so a cache blip does not block
password-reset/invite mail.

Local SMTP is Mailpit, not Google Workspace.

Host Node API publishes to Compose Redis at `redis://localhost:6380` (`apps/api/.env`). This service, inside Compose, reads the same instance at `redis://redis:6379`. Host port 6380 maps to container 6379 so Windows/WSL Redis on 6379 cannot intercept events.

## Verify

```powershell
docker compose --profile go up -d --build notification-service
cd apps/api
npm run dev
```

```powershell
docker exec cm-pm-redis redis-cli XLEN pm.events
curl -X POST http://localhost:3000/api/v1/auth/password-reset/request `
  -H "Content-Type: application/json" `
  -d "{\"email\":\"admin-a@acme.example\"}"
docker exec cm-pm-redis redis-cli XLEN pm.events
```

`XLEN` must increase after the API call. Open http://localhost:8025 — the reset email should appear. Metrics: http://localhost:8081/metrics

Email links use `APP_PUBLIC_URL` (Compose / `.env`, default `http://localhost:5173`). Change that env var when the Vite app or production domain is known — it is not hardcoded.
