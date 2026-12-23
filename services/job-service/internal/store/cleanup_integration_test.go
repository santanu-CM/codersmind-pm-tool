package store

// Real Postgres + MinIO check for file_cleanup. Skipped unless both are given:
//
//	JOB_TEST_DATABASE_URL=postgres://pmtool:pmtool@localhost:5433/pmtool
//	JOB_TEST_S3_ENDPOINT=http://localhost:9000  (JOB_TEST_S3_ACCESS_KEY / _SECRET_KEY, default pmtool / pmtoolminio)
//
// It works in a throwaway schema with the columns file_cleanup reads (same
// names/types as the Prisma tables) and a throwaway bucket, and drops both.

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/codersmind/job-service/internal/jobs/cleanup"
	"github.com/codersmind/job-service/internal/objectstore"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/minio/minio-go/v7"
)

const fixtureDDL = `
CREATE TYPE "TaskAttachmentKind" AS ENUM ('file', 'comment');
CREATE TABLE task_attachments (
  id UUID PRIMARY KEY, r2_key TEXT NOT NULL, kind "TaskAttachmentKind" NOT NULL DEFAULT 'file',
  comment_id UUID, proof_root_id UUID REFERENCES task_attachments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE proof_annotations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attachment_id UUID NOT NULL REFERENCES task_attachments(id) ON DELETE CASCADE);
CREATE TABLE discussion_message_attachments (
  id UUID PRIMARY KEY, r2_key TEXT NOT NULL, message_id UUID,
  proof_root_id UUID REFERENCES discussion_message_attachments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE discussion_proof_annotations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attachment_id UUID NOT NULL REFERENCES discussion_message_attachments(id) ON DELETE CASCADE);
`

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func TestFileCleanupAgainstPostgresAndMinIO(t *testing.T) {
	dbURL, s3URL := os.Getenv("JOB_TEST_DATABASE_URL"), os.Getenv("JOB_TEST_S3_ENDPOINT")
	if dbURL == "" || s3URL == "" {
		t.Skip("JOB_TEST_DATABASE_URL / JOB_TEST_S3_ENDPOINT not set")
	}
	ctx := context.Background()
	suffix := fmt.Sprintf("%d", time.Now().UnixNano())
	schema := "file_cleanup_test_" + suffix

	admin, err := Connect(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	if _, err := admin.Exec(ctx, `CREATE SCHEMA `+schema); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(ctx, `DROP SCHEMA `+schema+` CASCADE`)

	pcfg, err := pgxpool.ParseConfig(dbURL)
	if err != nil {
		t.Fatal(err)
	}
	pcfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, pcfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(ctx, fixtureDDL); err != nil {
		t.Fatal(err)
	}

	bucket := "file-cleanup-test-" + suffix
	objs, err := objectstore.New(objectstore.Config{
		Endpoint: s3URL, AccessKeyID: envOr("JOB_TEST_S3_ACCESS_KEY", "pmtool"),
		SecretKey: envOr("JOB_TEST_S3_SECRET_KEY", "pmtoolminio"), Bucket: bucket,
		Region: "us-east-1", ForcePathStyle: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := objs.Client.MakeBucket(ctx, bucket, minio.MakeBucketOptions{Region: "us-east-1"}); err != nil {
		t.Fatal(err)
	}
	defer func() {
		for o := range objs.Client.ListObjects(ctx, bucket, minio.ListObjectsOptions{Recursive: true}) {
			_ = objs.Client.RemoveObject(ctx, bucket, o.Key, minio.RemoveObjectOptions{})
		}
		_ = objs.Client.RemoveBucket(ctx, bucket)
	}()

	const (
		org  = "11111111-1111-4111-8111-111111111111"
		proj = "22222222-2222-4222-8222-222222222222"
		task = "33333333-3333-4333-8333-333333333333"
		disc = "44444444-4444-4444-8444-444444444444"
		cmt  = "55555555-5555-4555-8555-555555555555"
		msg  = "66666666-6666-4666-8666-666666666666"
	)
	n := 0
	newID := func() string { n++; return fmt.Sprintf("aaaaaaaa-aaaa-4aaa-8aaa-%012d", n) }
	tk := func(id string) string { return "orgs/" + org + "/projects/" + proj + "/tasks/" + task + "/" + id + "/f.png" }
	dk := func(id string) string {
		return "orgs/" + org + "/projects/" + proj + "/discussions/" + disc + "/attachments/" + id + "/f.png"
	}
	put := func(key string) {
		t.Helper()
		if _, err := objs.Client.PutObject(ctx, bucket, key, bytes.NewReader([]byte("x")), 1, minio.PutObjectOptions{}); err != nil {
			t.Fatal(err)
		}
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	old := time.Now().Add(-30 * 24 * time.Hour)
	expectGone, expectKept := []string{}, []string{}
	taskRow := func(kind string, comment, root *string, created time.Time, gone bool) string {
		id := newID()
		exec(`INSERT INTO task_attachments (id, r2_key, kind, comment_id, proof_root_id, created_at)
		      VALUES ($1, $2, $3, $4, $5, $6)`, id, tk(id), kind, comment, root, created)
		put(tk(id))
		if gone {
			expectGone = append(expectGone, tk(id))
		} else {
			expectKept = append(expectKept, tk(id))
		}
		return id
	}
	discRow := func(message, root *string, created time.Time, gone bool) string {
		id := newID()
		exec(`INSERT INTO discussion_message_attachments (id, r2_key, message_id, proof_root_id, created_at)
		      VALUES ($1, $2, $3, $4, $5)`, id, dk(id), message, root, created)
		put(dk(id))
		if gone {
			expectGone = append(expectGone, dk(id))
		} else {
			expectKept = append(expectKept, dk(id))
		}
		return id
	}
	c, m := cmt, msg

	taskRow("comment", nil, nil, old, true)              // abandoned / orphaned comment upload
	taskRow("comment", nil, nil, time.Now(), false)      // fresh draft
	taskRow("comment", &c, nil, old, false)              // linked comment upload
	root := taskRow("file", nil, nil, old, false)        // task File (proof root)
	taskRow("file", nil, &root, old, false)              // proof version
	annotated := taskRow("comment", nil, nil, old, false) // defensive: annotated → keep
	exec(`INSERT INTO proof_annotations (attachment_id) VALUES ($1)`, annotated)

	discRow(nil, nil, old, true)          // abandoned discussion draft
	discRow(nil, nil, time.Now(), false)  // fresh draft
	droot := discRow(&m, nil, old, false) // linked file
	discRow(&m, &droot, old, false)       // proof version
	dAnnotated := discRow(nil, nil, old, false)
	exec(`INSERT INTO discussion_proof_annotations (attachment_id) VALUES ($1)`, dAnnotated)

	// Keyless objects (rejected `complete`): MinIO stamps LastModified = now,
	// so run with a clock 2 days ahead and a draft age that still keeps the
	// "fresh" rows (inserted with now()).
	rejected := tk(newID())
	put(rejected)
	expectGone = append(expectGone, rejected)
	other := "orgs/" + org + "/imports/b/x.csv"
	put(other)
	expectKept = append(expectKept, other)

	runAt := time.Now().Add(48 * time.Hour)
	cfg := cleanup.Config{DraftMinAge: 7 * 24 * time.Hour, ObjectMinAge: 24 * time.Hour, BatchSize: 2, MaxDeletes: 100}
	st := Store{Pool: pool}

	dry := cfg
	dry.DryRun = true
	res, err := cleanup.Run(ctx, runAt, dry, st, objs)
	if err != nil {
		t.Fatal(err)
	}
	if res.WouldDelete != 3 {
		t.Fatalf("dry run would delete %d, want 3", res.WouldDelete)
	}
	for _, k := range append(append([]string{}, expectGone...), expectKept...) {
		if !exists(t, objs, k) {
			t.Fatalf("dry run removed %s", k)
		}
	}

	res, err = cleanup.Run(ctx, runAt, cfg, st, objs)
	if err != nil {
		t.Fatal(err)
	}
	if res.RowsDeleted[cleanup.TaskAttachments] != 1 || res.RowsDeleted[cleanup.DiscussionAttachments] != 1 || res.ObjectsDeleted != 1 {
		t.Fatalf("res = %+v", res)
	}
	for _, k := range expectGone {
		if exists(t, objs, k) {
			t.Fatalf("%s should be deleted", k)
		}
	}
	for _, k := range expectKept {
		if !exists(t, objs, k) {
			t.Fatalf("%s should be kept", k)
		}
	}
	var rows int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM task_attachments) + (SELECT count(*) FROM discussion_message_attachments)`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 9 {
		t.Fatalf("rows left = %d, want 9", rows)
	}

	res, err = cleanup.Run(ctx, runAt, cfg, st, objs)
	if err != nil || res.ObjectsDeleted != 0 || len(res.RowsDeleted) != 0 {
		t.Fatalf("rerun res=%+v err=%v", res, err)
	}
}

func exists(t *testing.T, s *objectstore.Store, key string) bool {
	t.Helper()
	_, err := s.Client.StatObject(context.Background(), s.Bucket, key, minio.StatObjectOptions{})
	if err == nil {
		return true
	}
	if strings.Contains(minio.ToErrorResponse(err).Code, "NoSuchKey") {
		return false
	}
	t.Fatalf("stat %s: %v", key, err)
	return false
}
