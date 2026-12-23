// Package cleanup implements the file_cleanup job (DECISIONS.md 2026-11-28).
//
// Two phases per run:
//  1. Draft rows: unlinked task comment uploads (kind = comment, comment_id IS
//     NULL — abandoned drafts and rows orphaned by comment delete) and unlinked
//     discussion message attachments (message_id IS NULL), older than
//     DraftMinAge and never part of a proof family or annotated. The row is
//     deleted first (atomic re-check of every predicate), then its object.
//  2. Keyless objects: attachment-shaped keys in the bucket that no row in
//     either table references (rejected `complete` calls, failed best-effort
//     deletes), older than ObjectMinAge.
//
// Anything a row still references — Files, linked comment uploads, linked
// discussion files, proof versions — is never deleted.
package cleanup

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
	"time"
)

type Table string

const (
	TaskAttachments       Table = "task_attachments"
	DiscussionAttachments Table = "discussion_message_attachments"
)

var Tables = []Table{TaskAttachments, DiscussionAttachments}

// KeyPrefix is the only prefix listed; KeyPattern narrows it to attachment
// objects so imports (orgs/{org}/imports/...) and anything else are untouched.
const KeyPrefix = "orgs/"

const uuidRe = `[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`

var KeyPattern = regexp.MustCompile(`^orgs/` + uuidRe + `/projects/` + uuidRe +
	`/(tasks/` + uuidRe + `|discussions/` + uuidRe + `/attachments)/` + uuidRe + `/[^/]+$`)

type Config struct {
	DryRun       bool
	DraftMinAge  time.Duration
	ObjectMinAge time.Duration
	BatchSize    int
	MaxDeletes   int
}

type Draft struct {
	ID  string
	Key string
}

type DB interface {
	// ListDrafts returns eligible drafts created before cutoff with id > afterID, ordered by id.
	ListDrafts(ctx context.Context, table Table, cutoff time.Time, afterID string, limit int) ([]Draft, error)
	// DeleteDraft deletes the row only if it is still eligible; returns its key when deleted.
	DeleteDraft(ctx context.Context, table Table, id string, cutoff time.Time) (key string, deleted bool, err error)
	// KnownKeys returns the subset of keys referenced by a row in either table.
	KnownKeys(ctx context.Context, keys []string) (map[string]bool, error)
}

type Object struct {
	Key          string
	LastModified time.Time
}

type Objects interface {
	List(ctx context.Context, prefix string, fn func(Object) error) error
	Delete(ctx context.Context, key string) error
}

type Result struct {
	RowsDeleted    map[Table]int
	ObjectsDeleted int // objects removed in the keyless sweep
	WouldDelete    int // dry-run: rows + keyless objects that would have been removed
	ObjectErrors   int // storage deletes that failed (retried by a later sweep)
	ObjectsScanned int
	LimitReached   bool
}

var errLimit = fmt.Errorf("file_cleanup max deletes reached")

func Run(ctx context.Context, now time.Time, cfg Config, db DB, objs Objects) (Result, error) {
	res := Result{RowsDeleted: map[Table]int{}}
	if cfg.BatchSize <= 0 {
		cfg.BatchSize = 200
	}
	budget := func() bool {
		if cfg.MaxDeletes <= 0 {
			return true
		}
		used := res.ObjectsDeleted + res.WouldDelete
		for _, n := range res.RowsDeleted {
			used += n
		}
		if used >= cfg.MaxDeletes {
			res.LimitReached = true
			return false
		}
		return true
	}

	draftCutoff := now.Add(-cfg.DraftMinAge)
	for _, table := range Tables {
		after := ""
		for {
			if !budget() {
				return res, nil
			}
			drafts, err := db.ListDrafts(ctx, table, draftCutoff, after, cfg.BatchSize)
			if err != nil {
				return res, fmt.Errorf("list drafts %s: %w", table, err)
			}
			for _, d := range drafts {
				after = d.ID
				if !budget() {
					return res, nil
				}
				if cfg.DryRun {
					res.WouldDelete++
					slog.Info("file_cleanup_would_delete_row", "table", string(table), "id", d.ID)
					continue
				}
				key, deleted, err := db.DeleteDraft(ctx, table, d.ID, draftCutoff)
				if err != nil {
					return res, fmt.Errorf("delete draft %s %s: %w", table, d.ID, err)
				}
				if !deleted {
					continue // linked or changed since listing
				}
				res.RowsDeleted[table]++
				slog.Info("file_cleanup_row_deleted", "table", string(table), "id", d.ID)
				if err := objs.Delete(ctx, key); err != nil {
					// Row is gone; the object is now keyless and the sweep retries it.
					res.ObjectErrors++
					slog.Warn("file_cleanup_object_delete_failed", "table", string(table), "id", d.ID, "err", err.Error())
				}
			}
			if len(drafts) < cfg.BatchSize {
				break
			}
		}
	}

	objectCutoff := now.Add(-cfg.ObjectMinAge)
	batch := make([]string, 0, cfg.BatchSize)
	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		known, err := db.KnownKeys(ctx, batch)
		if err != nil {
			return fmt.Errorf("known keys: %w", err)
		}
		for _, key := range batch {
			if known[key] {
				continue
			}
			if !budget() {
				return errLimit
			}
			if cfg.DryRun {
				res.WouldDelete++
				slog.Info("file_cleanup_would_delete_object", "key", key)
				continue
			}
			if err := objs.Delete(ctx, key); err != nil {
				res.ObjectErrors++
				slog.Warn("file_cleanup_object_delete_failed", "key", key, "err", err.Error())
				continue
			}
			res.ObjectsDeleted++
			slog.Info("file_cleanup_object_deleted", "key", key)
		}
		batch = batch[:0]
		return nil
	}
	err := objs.List(ctx, KeyPrefix, func(o Object) error {
		res.ObjectsScanned++
		if !KeyPattern.MatchString(o.Key) || !o.LastModified.Before(objectCutoff) {
			return nil
		}
		batch = append(batch, o.Key)
		if len(batch) >= cfg.BatchSize {
			return flush()
		}
		return nil
	})
	if err == nil {
		err = flush()
	}
	if err == errLimit {
		return res, nil
	}
	if err != nil {
		return res, fmt.Errorf("object sweep: %w", err)
	}
	return res, nil
}
