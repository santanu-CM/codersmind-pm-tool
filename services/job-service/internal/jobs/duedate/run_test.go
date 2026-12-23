package duedate

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

type memLedger struct {
	keys map[string]struct{}
}

func (m *memLedger) RecordAndPublish(_ context.Context, key SendKey, publish func() error) (bool, error) {
	if m.keys == nil {
		m.keys = map[string]struct{}{}
	}
	id := fmt.Sprintf("%s|%s|%s|%s", key.TaskID, key.DueDate.Format("2006-01-02"), key.Kind, key.AssigneeUserID)
	if _, ok := m.keys[id]; ok {
		return false, nil
	}
	if err := publish(); err != nil {
		return false, err
	}
	m.keys[id] = struct{}{}
	return true, nil
}

func (m *memLedger) seed(key SendKey) {
	_, _ = m.RecordAndPublish(context.Background(), key, func() error { return nil })
}

type memPublisher struct {
	events []Event
}

func (p *memPublisher) Publish(_ context.Context, ev Event) error {
	p.events = append(p.events, ev)
	return nil
}

func TestProcessSkipsUnassigned(t *testing.T) {
	pub := &memPublisher{}
	res, err := Process(context.Background(), time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC), []Candidate{{
		TaskID: "t1", OrgID: "o1", DueDate: time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC),
	}}, &memLedger{}, pub)
	if err != nil {
		t.Fatal(err)
	}
	if res.Published != 0 || len(pub.events) != 0 {
		t.Fatalf("unassigned must not publish: %+v events=%d", res, len(pub.events))
	}
}

func TestDoubleRunPublishesOnce(t *testing.T) {
	now := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	cands := []Candidate{{
		TaskID:         "t1",
		OrgID:          "o1",
		AssigneeUserID: "u1",
		Email:          "a@example.com",
		Timezone:       "UTC",
		DueDate:        time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC),
	}}
	ledger := &memLedger{}
	pub := &memPublisher{}

	first, err := Process(context.Background(), now, cands, ledger, pub)
	if err != nil {
		t.Fatal(err)
	}
	second, err := Process(context.Background(), now, cands, ledger, pub)
	if err != nil {
		t.Fatal(err)
	}
	if first.Published != 1 || second.Published != 0 || second.Skipped != 1 {
		t.Fatalf("first=%+v second=%+v", first, second)
	}
	if len(pub.events) != 1 {
		t.Fatalf("want 1 XADD, got %d", len(pub.events))
	}
	if pub.events[0].Kind != KindDueToday || pub.events[0].DueDate != "2026-09-15" {
		t.Fatalf("event=%+v", pub.events[0])
	}
}

func TestSeededSendRowThenTwoRunsNoXAdd(t *testing.T) {
	due := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)
	ledger := &memLedger{}
	ledger.seed(SendKey{TaskID: "t1", OrgID: "o1", DueDate: due, Kind: KindDueToday, AssigneeUserID: "u1"})
	pub := &memPublisher{}
	cands := []Candidate{{
		TaskID:         "t1",
		OrgID:          "o1",
		AssigneeUserID: "u1",
		Email:          "a@example.com",
		Timezone:       "UTC",
		DueDate:        due,
	}}
	now := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)

	for i := 0; i < 2; i++ {
		res, err := Process(context.Background(), now, cands, ledger, pub)
		if err != nil {
			t.Fatal(err)
		}
		if res.Published != 0 || res.Skipped != 1 {
			t.Fatalf("run %d: %+v", i, res)
		}
	}
	if len(pub.events) != 0 {
		t.Fatalf("seeded ledger must yield 0 XADD, got %d", len(pub.events))
	}
}

func TestMultiAssigneePublishesPerAssignee(t *testing.T) {
	now := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	due := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)
	cands := []Candidate{
		{TaskID: "t1", OrgID: "o1", AssigneeUserID: "u1", Email: "a@example.com", Timezone: "UTC", DueDate: due},
		{TaskID: "t1", OrgID: "o1", AssigneeUserID: "u2", Email: "b@example.com", Timezone: "UTC", DueDate: due},
	}
	ledger := &memLedger{}
	pub := &memPublisher{}

	first, err := Process(context.Background(), now, cands, ledger, pub)
	if err != nil {
		t.Fatal(err)
	}
	second, err := Process(context.Background(), now, cands, ledger, pub)
	if err != nil {
		t.Fatal(err)
	}
	if first.Published != 2 || second.Published != 0 || second.Skipped != 2 {
		t.Fatalf("first=%+v second=%+v", first, second)
	}
	if len(pub.events) != 2 {
		t.Fatalf("want 2 XADD (one per assignee), got %d", len(pub.events))
	}
}

// flakyPublisher fails while down is true, like Redis being unreachable.
type flakyPublisher struct {
	memPublisher
	down bool
}

func (p *flakyPublisher) Publish(ctx context.Context, ev Event) error {
	if p.down {
		return errors.New("redis unavailable")
	}
	return p.memPublisher.Publish(ctx, ev)
}

func TestFailedPublishIsRetriedOnTheNextRun(t *testing.T) {
	now := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	due := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)
	cands := []Candidate{
		{TaskID: "t1", OrgID: "o1", AssigneeUserID: "u1", Email: "a@example.com", Timezone: "UTC", DueDate: due},
		{TaskID: "t2", OrgID: "o1", AssigneeUserID: "u1", Email: "a@example.com", Timezone: "UTC", DueDate: due},
	}
	ledger := &memLedger{}
	pub := &flakyPublisher{down: true}

	if _, err := Process(context.Background(), now, cands, ledger, pub); err == nil {
		t.Fatal("a failed publish must be reported")
	}
	pub.down = false
	res, err := Process(context.Background(), now, cands, ledger, pub)
	if err != nil {
		t.Fatal(err)
	}
	if res.Published != 2 || len(pub.events) != 2 {
		t.Fatalf("both reminders must go out after recovery: %+v events=%d", res, len(pub.events))
	}
}
