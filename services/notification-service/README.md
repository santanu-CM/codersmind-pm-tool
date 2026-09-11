# notification-service (minimal)

Consumes `pm.events` (Redis Streams consumer group `notification-service`) and emails:

- `password_reset_requested`
- `invite_created`

Unknown events are skipped. Tokens are used only to build email links and are never logged.

Local SMTP is Mailpit, not Google Workspace.

## Verify

```powershell
docker compose --profile go up -d --build notification-service
cd apps/api
npm run dev
```

```powershell
curl -X POST http://localhost:3000/api/v1/auth/password-reset/request `
  -H "Content-Type: application/json" `
  -d "{\"email\":\"admin-a@acme.example\"}"
```

Open http://localhost:8025 — the reset email should appear. Metrics: http://localhost:8081/metrics

Email links use `APP_PUBLIC_URL` (Compose / `.env`, default `http://localhost:5173`). Change that env var when the Vite app or production domain is known — it is not hardcoded.

On Windows, if the API returns 201 but Mailpit stays empty, Node may have published to a different Redis than Compose (`localhost:6379` can hit WSL relay instead of `cm-pm-redis`). Confirm with `docker exec cm-pm-redis redis-cli XLEN pm.events` after an invite or reset — the length must increase.
