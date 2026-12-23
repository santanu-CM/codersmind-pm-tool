package cleanup

import (
	"context"
	"errors"
	"sort"
	"testing"
	"time"
)

const (
	org  = "11111111-1111-1111-1111-111111111111"
	proj = "22222222-2222-2222-2222-222222222222"
	task = "33333333-3333-3333-3333-333333333333"
	disc = "44444444-4444-4444-4444-444444444444"
)

func taskKey(id string) string {
	return "orgs/" + org + "/projects/" + proj + "/tasks/" + task + "/" + id + "/a.png"
}

func discKey(id string) string {
	return "orgs/" + org + "/projects/" + proj + "/discussions/" + disc + "/attachments/" + id + "/a.png"
}

type fakeRow struct {
	Draft
	eligible bool
	created  time.Time
}

type fakeDB struct {
	rows map[Table][]*fakeRow
	// raceLink marks ids that get linked between ListDrafts and DeleteDraft.
	raceLink map[string]bool
}

func (f *fakeDB) ListDrafts(_ context.Context, t Table, cutoff time.Time, after string, limit int) ([]Draft, error) {
	var out []Draft
	rows := append([]*fakeRow(nil), f.rows[t]...)
	sort.Slice(rows, func(i, j int) bool { return rows[i].ID < rows[j].ID })
	for _, r := range rows {
		if r.ID > after && r.eligible && r.created.Before(cutoff) {
			out = append(out, r.Draft)
			if len(out) == limit {
				break
			}
		}
	}
	return out, nil
}

func (f *fakeDB) DeleteDraft(_ context.Context, t Table, id string, cutoff time.Time) (string, bool, error) {
	if f.raceLink[id] {
		return "", false, nil
	}
	for i, r := range f.rows[t] {
		if r.ID == id && r.eligible && r.created.Before(cutoff) {
			f.rows[t] = append(f.rows[t][:i], f.rows[t][i+1:]...)
			return r.Key, true, nil
		}
	}
	return "", false, nil
}

func (f *fakeDB) KnownKeys(_ context.Context, keys []string) (map[string]bool, error) {
	out := map[string]bool{}
	for _, rows := range f.rows {
		for _, r := range rows {
			for _, k := range keys {
				if r.Key == k {
					out[k] = true
				}
			}
		}
	}
	return out, nil
}

type fakeObjects struct {
	objs      map[string]time.Time
	deleted   []string
	failFirst bool
}

func (f *fakeObjects) List(_ context.Context, prefix string, fn func(Object) error) error {
	keys := make([]string, 0, len(f.objs))
	for k := range f.objs {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		if err := fn(Object{Key: k, LastModified: f.objs[k]}); err != nil {
			return err
		}
	}
	return nil
}

func (f *fakeObjects) Delete(_ context.Context, key string) error {
	if f.failFirst {
		f.failFirst = false
		return errors.New("boom")
	}
	delete(f.objs, key)
	f.deleted = append(f.deleted, key)
	return nil
}

func id(n byte) string {
	b := []byte("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa00")
	b[34] = '0' + n/10
	b[35] = '0' + n%10
	return string(b)
}

var now = time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)

func cfg() Config {
	return Config{DraftMinAge: 7 * 24 * time.Hour, ObjectMinAge: 24 * time.Hour, BatchSize: 2, MaxDeletes: 100}
}

func scenario() (*fakeDB, *fakeObjects) {
	old := now.Add(-30 * 24 * time.Hour)
	db := &fakeDB{rows: map[Table][]*fakeRow{
		TaskAttachments: {
			{Draft{id(1), taskKey(id(1))}, true, old},                     // stale draft → delete
			{Draft{id(2), taskKey(id(2))}, false, old},                    // linked / File / proof → keep
			{Draft{id(3), taskKey(id(3))}, true, now.Add(-time.Hour)},     // fresh draft → keep
			{Draft{id(4), taskKey(id(4))}, true, old},                     // stale draft → delete
			{Draft{id(5), taskKey(id(5))}, true, old},                     // stale draft → delete
		},
		DiscussionAttachments: {
			{Draft{id(6), discKey(id(6))}, true, old},  // stale draft → delete
			{Draft{id(7), discKey(id(7))}, false, old}, // linked → keep
		},
	}}
	objs := &fakeObjects{objs: map[string]time.Time{}}
	for _, rows := range db.rows {
		for _, r := range rows {
			objs.objs[r.Key] = old
		}
	}
	objs.objs[taskKey(id(20))] = old                          // rejected complete → delete
	objs.objs[discKey(id(21))] = old                          // rejected complete → delete
	objs.objs[taskKey(id(22))] = now.Add(-10 * time.Minute)   // upload in flight → keep
	objs.objs["orgs/"+org+"/imports/b/file.csv"] = old        // not an attachment → keep
	objs.objs["orgs/"+org+"/projects/"+proj+"/other.png"] = old // unknown shape → keep
	return db, objs
}

func TestRunDeletesOnlyEligible(t *testing.T) {
	db, objs := scenario()
	res, err := Run(context.Background(), now, cfg(), db, objs)
	if err != nil {
		t.Fatal(err)
	}
	if res.RowsDeleted[TaskAttachments] != 3 || res.RowsDeleted[DiscussionAttachments] != 1 {
		t.Fatalf("rows deleted = %v", res.RowsDeleted)
	}
	if res.ObjectsDeleted != 2 {
		t.Fatalf("keyless objects deleted = %d", res.ObjectsDeleted)
	}
	want := map[string]bool{
		taskKey(id(1)): true, taskKey(id(4)): true, taskKey(id(5)): true, discKey(id(6)): true,
		taskKey(id(20)): true, discKey(id(21)): true,
	}
	if len(objs.deleted) != len(want) {
		t.Fatalf("deleted %v", objs.deleted)
	}
	for _, k := range objs.deleted {
		if !want[k] {
			t.Fatalf("unexpected delete %s", k)
		}
	}
	for _, keep := range []string{taskKey(id(2)), taskKey(id(3)), discKey(id(7)), taskKey(id(22))} {
		if _, ok := objs.objs[keep]; !ok {
			t.Fatalf("%s was deleted", keep)
		}
	}
	// Idempotent: a second run finds nothing.
	res, err = Run(context.Background(), now, cfg(), db, objs)
	if err != nil || res.ObjectsDeleted != 0 || len(res.RowsDeleted) != 0 {
		t.Fatalf("second run res=%+v err=%v", res, err)
	}
}

func TestDryRunDeletesNothing(t *testing.T) {
	db, objs := scenario()
	c := cfg()
	c.DryRun = true
	before := len(objs.objs)
	res, err := Run(context.Background(), now, c, db, objs)
	if err != nil {
		t.Fatal(err)
	}
	if len(objs.deleted) != 0 || len(objs.objs) != before {
		t.Fatalf("dry run deleted %v", objs.deleted)
	}
	if res.WouldDelete != 6 {
		t.Fatalf("would delete = %d", res.WouldDelete)
	}
}

func TestMaxDeletesStopsRun(t *testing.T) {
	db, objs := scenario()
	c := cfg()
	c.MaxDeletes = 2
	res, err := Run(context.Background(), now, c, db, objs)
	if err != nil {
		t.Fatal(err)
	}
	if !res.LimitReached || len(objs.deleted) != 2 {
		t.Fatalf("res=%+v deleted=%v", res, objs.deleted)
	}
}

func TestRaceLinkedDraftIsKept(t *testing.T) {
	db, objs := scenario()
	db.raceLink = map[string]bool{id(1): true}
	if _, err := Run(context.Background(), now, cfg(), db, objs); err != nil {
		t.Fatal(err)
	}
	if _, ok := objs.objs[taskKey(id(1))]; !ok {
		t.Fatal("object of a row linked mid-run was deleted")
	}
}

func TestObjectDeleteFailureLeavesKeylessObjectForNextSweep(t *testing.T) {
	db, objs := scenario()
	objs.failFirst = true // first delete = object of the first draft row
	res, err := Run(context.Background(), now, cfg(), db, objs)
	if err != nil {
		t.Fatal(err)
	}
	if res.ObjectErrors != 1 {
		t.Fatalf("object errors = %d", res.ObjectErrors)
	}
	// Same run's sweep already picks the now-keyless object up.
	if _, ok := objs.objs[taskKey(id(1))]; ok {
		t.Fatal("keyless object not swept")
	}
}

func TestKeyPattern(t *testing.T) {
	for _, k := range []string{taskKey(id(1)), discKey(id(1))} {
		if !KeyPattern.MatchString(k) {
			t.Fatalf("should match %s", k)
		}
	}
	for _, k := range []string{
		"orgs/" + org + "/imports/" + id(1) + "/x.csv",
		taskKey(id(1)) + "/extra",
		"orgs/" + org + "/projects/" + proj + "/tasks/" + task + "/" + id(1) + "/",
	} {
		if KeyPattern.MatchString(k) {
			t.Fatalf("should not match %s", k)
		}
	}
}
