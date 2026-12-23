package store

import (
	"context"
	"errors"
	"os"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/codersmind/job-service/internal/jobs/duedate"
	"github.com/codersmind/job-service/internal/migrate"
	"github.com/codersmind/job-service/migrations"
)

// These tests need a Postgres database that already has the Prisma migrations
// applied. They are skipped unless TEST_DATABASE_URL is set.
func testStore(t *testing.T) Store {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	pool, err := Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := migrate.Apply(ctx, pool, migrations.Files); err != nil {
		t.Fatal(err)
	}
	return Store{Pool: pool}
}

func (s Store) one(t *testing.T, sql string, args ...any) string {
	t.Helper()
	var id string
	if err := s.Pool.QueryRow(context.Background(), sql, args...).Scan(&id); err != nil {
		t.Fatalf("%v\n%s", err, sql)
	}
	return id
}

func (s Store) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := s.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%v\n%s", err, sql)
	}
}

func (s Store) newOrg(t *testing.T) string {
	t.Helper()
	org := s.one(t, `INSERT INTO organizations (name, slug, updated_at)
		VALUES ('Store Test', 'store-test-' || gen_random_uuid(), now()) RETURNING id::text`)
	t.Cleanup(func() {
		s.exec(t, `DELETE FROM due_date_reminder_sends WHERE org_id = $1::uuid`, org)
		s.exec(t, `DELETE FROM tasks WHERE org_id = $1::uuid`, org)
		s.exec(t, `DELETE FROM organizations WHERE id = $1::uuid`, org)
	})
	return org
}

func (s Store) newProject(t *testing.T, org string) string {
	t.Helper()
	return s.one(t, `INSERT INTO projects (org_id, name, updated_at)
		VALUES ($1::uuid, 'P', now()) RETURNING id::text`, org)
}

func (s Store) newUser(t *testing.T, org, role string) string {
	t.Helper()
	user := s.one(t, `INSERT INTO users (email, name, updated_at)
		VALUES (gen_random_uuid() || '@store.test', 'U', now()) RETURNING id::text`)
	t.Cleanup(func() { s.exec(t, `DELETE FROM users WHERE id = $1::uuid`, user) })
	s.exec(t, `INSERT INTO org_members (org_id, user_id, role, updated_at)
		VALUES ($1::uuid, $2::uuid, $3::"OrgRole", now())`, org, user, role)
	return user
}

func (s Store) joinProject(t *testing.T, org, project, user string) {
	t.Helper()
	s.exec(t, `INSERT INTO project_members (org_id, project_id, user_id, role, updated_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, 'member', now())`, org, project, user)
}

var taskNumber = 0

func (s Store) newOverdueTask(t *testing.T, org, project, assignee, title string) string {
	t.Helper()
	taskNumber++
	stage := s.one(t, `INSERT INTO stages (org_id, project_id, name, position, updated_at)
		VALUES ($1::uuid, $2::uuid, 'S' || $3::int, $3::int, now()) RETURNING id::text`, org, project, taskNumber)
	list := s.one(t, `INSERT INTO task_lists (org_id, project_id, name, position, updated_at)
		VALUES ($1::uuid, $2::uuid, 'L' || $3::int, $3::int, now()) RETURNING id::text`, org, project, taskNumber)
	task := s.one(t, `INSERT INTO tasks (org_id, project_id, stage_id, task_list_id, number, title, position, due_date, updated_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::int, $6, 0, '2026-09-01', now()) RETURNING id::text`,
		org, project, stage, list, taskNumber, title)
	s.exec(t, `INSERT INTO task_assignees (org_id, task_id, user_id) VALUES ($1::uuid, $2::uuid, $3::uuid)`, org, task, assignee)
	return task
}

func TestListDueCandidatesOnlyReturnsPeopleWhoCanSeeTheTask(t *testing.T) {
	s := testStore(t)
	org := s.newOrg(t)
	project := s.newProject(t, org)

	member := s.newUser(t, org, "member")
	s.joinProject(t, org, project, member)
	s.newOverdueTask(t, org, project, member, "project member")

	client := s.newUser(t, org, "client")
	s.joinProject(t, org, project, client)
	s.newOverdueTask(t, org, project, client, "project client")

	// Admins and managers see every project without a project_members row.
	s.newOverdueTask(t, org, project, s.newUser(t, org, "admin"), "admin")
	s.newOverdueTask(t, org, project, s.newUser(t, org, "manager"), "manager")

	s.newOverdueTask(t, org, project, s.newUser(t, org, "member"), "BAD removed from project")

	disabled := s.newUser(t, org, "admin")
	s.newOverdueTask(t, org, project, disabled, "BAD disabled member")
	s.exec(t, `UPDATE org_members SET disabled_at = now() WHERE user_id = $1::uuid`, disabled)

	deletedUser := s.newUser(t, org, "admin")
	s.newOverdueTask(t, org, project, deletedUser, "BAD deleted user")
	s.exec(t, `UPDATE users SET deleted_at = now() WHERE id = $1::uuid`, deletedUser)

	// Active in another org only: that membership must not count here.
	otherOrg := s.newOrg(t)
	outsider := s.newUser(t, otherOrg, "admin")
	s.newOverdueTask(t, org, project, outsider, "BAD other org")

	deletedProject := s.newProject(t, org)
	s.newOverdueTask(t, org, deletedProject, s.newUser(t, org, "admin"), "BAD deleted project")
	s.exec(t, `UPDATE projects SET deleted_at = now() WHERE id = $1::uuid`, deletedProject)

	rows, err := s.ListDueCandidates(context.Background(), time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, row := range rows {
		if row.OrgID == org {
			got = append(got, row.Title)
		}
	}
	sort.Strings(got)
	want := "admin, manager, project client, project member"
	if strings.Join(got, ", ") != want {
		t.Fatalf("got  %s\nwant %s", strings.Join(got, ", "), want)
	}
}

func TestRecordAndPublishKeepsTheRowOnlyIfPublishSucceeds(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	org := s.newOrg(t)
	project := s.newProject(t, org)
	user := s.newUser(t, org, "admin")
	key := duedate.SendKey{
		TaskID:         s.newOverdueTask(t, org, project, user, "t"),
		OrgID:          org,
		DueDate:        time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC),
		Kind:           duedate.KindOverdue,
		AssigneeUserID: user,
	}

	down := errors.New("redis unavailable")
	if sent, err := s.RecordAndPublish(ctx, key, func() error { return down }); sent || !errors.Is(err, down) {
		t.Fatalf("failed publish: sent=%v err=%v", sent, err)
	}
	if sent, err := s.RecordAndPublish(ctx, key, func() error { return nil }); !sent || err != nil {
		t.Fatalf("retry must send: sent=%v err=%v", sent, err)
	}
	sent, err := s.RecordAndPublish(ctx, key, func() error {
		t.Error("an already sent reminder must not be published again")
		return nil
	})
	if sent || err != nil {
		t.Fatalf("repeat: sent=%v err=%v", sent, err)
	}
}
