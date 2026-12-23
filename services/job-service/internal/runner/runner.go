package runner

import (
	"context"
	"log/slog"
	"time"

	"github.com/codersmind/job-service/internal/jobs/cleanup"
	"github.com/codersmind/job-service/internal/jobs/duedate"
	"github.com/codersmind/job-service/internal/jobs/projectstats"
	"github.com/codersmind/job-service/internal/metrics"
	"github.com/codersmind/job-service/internal/store"
)

type Runner struct {
	Store    store.Store
	Pub      duedate.Publisher
	Metrics  *metrics.Counters
	StaleAfter time.Duration
	Now      func() time.Time

	Cleanup cleanup.Config
	Objects cleanup.Objects // nil → file_cleanup is skipped (storage not configured)
}

func (r Runner) now() time.Time {
	if r.Now != nil {
		return r.Now().UTC()
	}
	return time.Now().UTC()
}

func (r Runner) DueDateReminders(ctx context.Context) {
	r.withRun(ctx, "due_date_reminder", func(ctx context.Context) error {
		cands, err := r.Store.ListDueCandidates(ctx, r.now())
		if err != nil {
			return err
		}
		res, err := duedate.Process(ctx, r.now(), cands, r.Store, r.Pub)
		if err != nil {
			return err
		}
		r.Metrics.Published.Add(int64(res.Published))
		r.Metrics.SkippedLedger.Add(int64(res.Skipped))
		slog.Info("due_date_reminder_done", "candidates", len(cands), "published", res.Published, "skipped", res.Skipped)
		return nil
	})
}

func (r Runner) FileCleanup(ctx context.Context) {
	if r.Objects == nil {
		r.Metrics.CleanupSkipped.Add(1)
		slog.Info("file_cleanup_skipped", "reason", "storage_not_configured")
		return
	}
	r.withRun(ctx, "file_cleanup", func(ctx context.Context) error {
		start := time.Now()
		res, err := cleanup.Run(ctx, r.now(), r.Cleanup, r.Store, r.Objects)
		r.Metrics.CleanupTaskRowsDeleted.Add(int64(res.RowsDeleted[cleanup.TaskAttachments]))
		r.Metrics.CleanupDiscussionRowsDeleted.Add(int64(res.RowsDeleted[cleanup.DiscussionAttachments]))
		r.Metrics.CleanupObjectsDeleted.Add(int64(res.ObjectsDeleted))
		r.Metrics.CleanupWouldDelete.Add(int64(res.WouldDelete))
		r.Metrics.CleanupObjectErrors.Add(int64(res.ObjectErrors))
		slog.Info("file_cleanup_done",
			"dry_run", r.Cleanup.DryRun,
			"task_rows_deleted", res.RowsDeleted[cleanup.TaskAttachments],
			"discussion_rows_deleted", res.RowsDeleted[cleanup.DiscussionAttachments],
			"objects_deleted", res.ObjectsDeleted,
			"would_delete", res.WouldDelete,
			"object_errors", res.ObjectErrors,
			"objects_scanned", res.ObjectsScanned,
			"limit_reached", res.LimitReached,
			"duration_ms", time.Since(start).Milliseconds())
		return err
	})
}

func (r Runner) ProjectDailyStats(ctx context.Context) {
	r.withRun(ctx, "project_daily_stats", func(ctx context.Context) error {
		n, err := projectstats.Run(ctx, r.now(), r.Store)
		if err != nil {
			return err
		}
		slog.Info("project_daily_stats_done", "rows", n)
		return nil
	})
}

func (r Runner) withRun(ctx context.Context, jobName string, fn func(context.Context) error) {
	if _, err := r.Store.ReclaimStale(ctx, jobName, r.StaleAfter); err != nil {
		slog.Error("job_reclaim_failed", "job", jobName, "err", err.Error())
		return
	}
	id, started, err := r.Store.TryStartRun(ctx, jobName)
	if err != nil {
		slog.Error("job_start_failed", "job", jobName, "err", err.Error())
		r.Metrics.RunsFailed.Add(1)
		return
	}
	if !started {
		slog.Info("job_already_running", "job", jobName)
		return
	}
	r.Metrics.Runs.Add(1)
	if err := fn(ctx); err != nil {
		r.Metrics.RunsFailed.Add(1)
		slog.Error("job_failed", "job", jobName, "err", err.Error())
		_ = r.Store.FinishRun(ctx, id, "failed", err.Error())
		return
	}
	if err := r.Store.FinishRun(ctx, id, "succeeded", ""); err != nil {
		slog.Error("job_finish_failed", "job", jobName, "err", err.Error())
	}
}
