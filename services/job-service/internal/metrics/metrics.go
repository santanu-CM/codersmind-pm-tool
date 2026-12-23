package metrics

import (
	"fmt"
	"net/http"
	"sync/atomic"
)

type Counters struct {
	Runs           atomic.Int64
	RunsFailed     atomic.Int64
	Published      atomic.Int64
	SkippedLedger  atomic.Int64
	CleanupSkipped atomic.Int64 // file_cleanup runs skipped: storage not configured

	CleanupTaskRowsDeleted       atomic.Int64
	CleanupDiscussionRowsDeleted atomic.Int64
	CleanupObjectsDeleted        atomic.Int64
	CleanupWouldDelete           atomic.Int64
	CleanupObjectErrors          atomic.Int64
}

func (c *Counters) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4")
		counter := func(name, help string, lines ...string) {
			fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s counter\n", name, help, name)
			for _, l := range lines {
				fmt.Fprintln(w, l)
			}
		}
		counter("job_runs_total", "Job executions that started.",
			fmt.Sprintf("job_runs_total %d", c.Runs.Load()))
		counter("job_runs_failed_total", "Job executions that finished failed.",
			fmt.Sprintf("job_runs_failed_total %d", c.RunsFailed.Load()))
		counter("job_reminders_published_total", "due_date_reminder events written to pm.events.",
			fmt.Sprintf("job_reminders_published_total %d", c.Published.Load()))
		counter("job_reminders_skipped_total", "Candidates skipped because the ledger already had a send.",
			fmt.Sprintf("job_reminders_skipped_total %d", c.SkippedLedger.Load()))
		counter("job_file_cleanup_skipped_total", "file_cleanup runs skipped because object storage is not configured.",
			fmt.Sprintf("job_file_cleanup_skipped_total %d", c.CleanupSkipped.Load()))
		counter("job_file_cleanup_rows_deleted_total", "Unlinked attachment rows deleted by file_cleanup.",
			fmt.Sprintf(`job_file_cleanup_rows_deleted_total{table="task_attachments"} %d`, c.CleanupTaskRowsDeleted.Load()),
			fmt.Sprintf(`job_file_cleanup_rows_deleted_total{table="discussion_message_attachments"} %d`, c.CleanupDiscussionRowsDeleted.Load()))
		counter("job_file_cleanup_objects_deleted_total", "Keyless attachment objects deleted by the bucket sweep.",
			fmt.Sprintf("job_file_cleanup_objects_deleted_total %d", c.CleanupObjectsDeleted.Load()))
		counter("job_file_cleanup_would_delete_total", "Rows and objects a dry run would have deleted.",
			fmt.Sprintf("job_file_cleanup_would_delete_total %d", c.CleanupWouldDelete.Load()))
		counter("job_file_cleanup_object_errors_total", "Object deletes that failed (retried by a later sweep).",
			fmt.Sprintf("job_file_cleanup_object_errors_total %d", c.CleanupObjectErrors.Load()))
	})
}
