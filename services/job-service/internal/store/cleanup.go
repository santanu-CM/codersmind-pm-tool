package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/codersmind/job-service/internal/jobs/cleanup"
	"github.com/jackc/pgx/v5"
)

// Eligibility predicates for file_cleanup (DECISIONS.md 2026-11-28). The same
// text is used by the list and the DELETE so a row linked, versioned or
// annotated after listing is never removed.
var draftPredicate = map[cleanup.Table]string{
	cleanup.TaskAttachments: `
		a.kind = 'comment'
		AND a.comment_id IS NULL
		AND a.proof_root_id IS NULL
		AND a.created_at < $1
		AND NOT EXISTS (SELECT 1 FROM task_attachments v WHERE v.proof_root_id = a.id)
		AND NOT EXISTS (SELECT 1 FROM proof_annotations p WHERE p.attachment_id = a.id)`,
	cleanup.DiscussionAttachments: `
		a.message_id IS NULL
		AND a.proof_root_id IS NULL
		AND a.created_at < $1
		AND NOT EXISTS (SELECT 1 FROM discussion_message_attachments v WHERE v.proof_root_id = a.id)
		AND NOT EXISTS (SELECT 1 FROM discussion_proof_annotations p WHERE p.attachment_id = a.id)`,
}

func predicate(table cleanup.Table) (string, error) {
	p, ok := draftPredicate[table]
	if !ok {
		return "", fmt.Errorf("unknown cleanup table %q", table)
	}
	return p, nil
}

func (s Store) ListDrafts(ctx context.Context, table cleanup.Table, cutoff time.Time, afterID string, limit int) ([]cleanup.Draft, error) {
	p, err := predicate(table)
	if err != nil {
		return nil, err
	}
	if afterID == "" {
		afterID = "00000000-0000-0000-0000-000000000000"
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT a.id::text, a.r2_key FROM `+string(table)+` a
		WHERE `+p+` AND a.id > $2::uuid
		ORDER BY a.id
		LIMIT $3`, cutoff.UTC(), afterID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []cleanup.Draft
	for rows.Next() {
		var d cleanup.Draft
		if err := rows.Scan(&d.ID, &d.Key); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s Store) DeleteDraft(ctx context.Context, table cleanup.Table, id string, cutoff time.Time) (string, bool, error) {
	p, err := predicate(table)
	if err != nil {
		return "", false, err
	}
	var key string
	err = s.Pool.QueryRow(ctx, `
		DELETE FROM `+string(table)+` a
		WHERE a.id = $2::uuid AND `+p+`
		RETURNING a.r2_key`, cutoff.UTC(), id).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return key, true, nil
}

func (s Store) KnownKeys(ctx context.Context, keys []string) (map[string]bool, error) {
	out := make(map[string]bool, len(keys))
	if len(keys) == 0 {
		return out, nil
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT r2_key FROM task_attachments WHERE r2_key = ANY($1::text[])
		UNION
		SELECT r2_key FROM discussion_message_attachments WHERE r2_key = ANY($1::text[])`, keys)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			return nil, err
		}
		out[k] = true
	}
	return out, rows.Err()
}
