# job-service

Scheduled Go runner (Section 3a). Cron is UTC, every 15 minutes (`*/15 * * * *`).

- `due_date_reminder` — scans incomplete tasks with at least one `task_assignees` row and publishes `due_date_reminder` to `pm.events` when each assignee's calendar day is tomorrow, today, or after `tasks.due_date` (Postgres `DATE`). Unassigned tasks (no join rows) are skipped. Idempotency is `due_date_reminder_sends` `(task_id, due_date, kind, assignee_user_id)`, not `job_runs` alone.
- `file_cleanup` — daily (`FILE_CLEANUP_CRON_SPEC`, default `30 3 * * *` UTC, plus once on start). Deletes unlinked task comment uploads (`kind = comment`, `comment_id IS NULL`) and unlinked discussion attachments (`message_id IS NULL`) older than `FILE_CLEANUP_DRAFT_MIN_AGE` (7d), then sweeps the bucket for attachment-shaped keys no row references, older than `FILE_CLEANUP_OBJECT_MIN_AGE` (24h). Never touches Files, linked rows, proof versions/roots, annotated rows, or non-attachment prefixes (imports). Row first, then object; a failed object delete is retried by the sweep. **Dry run by default** (`FILE_CLEANUP_DRY_RUN=true`). Needs `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (`R2_REGION`, `R2_FORCE_PATH_STYLE`); without endpoint/bucket it logs `file_cleanup_skipped reason=storage_not_configured`. Limits: `FILE_CLEANUP_BATCH_SIZE` (200), `FILE_CLEANUP_MAX_DELETES` (2000 per run). Design: `DECISIONS.md` 2026-11-28.

Every job is single-flight through `job_runs` (one `running` row per job name).

Go-owned tables (`job_runs`, `due_date_reminder_sends`) are applied at startup from `migrations/`. They are not in Prisma.

## Verify

```powershell
docker compose --profile go up -d --build job-service
```

Metrics: http://localhost:8082/metrics

```powershell
cd services/job-service
go test ./...
```

Real Postgres + MinIO check for `file_cleanup` (throwaway schema and bucket, both dropped):

```powershell
$env:JOB_TEST_DATABASE_URL = "postgres://pmtool:pmtool@localhost:5433/pmtool"
$env:JOB_TEST_S3_ENDPOINT = "http://localhost:9000"
go test ./internal/store -run FileCleanup -v
```
