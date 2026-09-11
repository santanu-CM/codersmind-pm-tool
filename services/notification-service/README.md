# notification-service (minimal)

Consumes `pm.events` (Redis Streams consumer group `notification-service`) and emails:

- `password_reset_requested`
- `invite_created`

Unknown events are skipped. Tokens are used only to build email links and are never logged.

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
