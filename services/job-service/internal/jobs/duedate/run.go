package duedate

import (
	"context"
	"fmt"
	"time"
)

type Candidate struct {
	TaskID         string
	OrgID          string
	ProjectID      string
	Title          string
	ProjectName    string
	AssigneeUserID string
	Email          string
	Timezone       string
	DueDate        time.Time
}

type SendKey struct {
	TaskID         string
	OrgID          string
	DueDate        time.Time
	Kind           Kind
	AssigneeUserID string
}

// Ledger remembers which reminders were sent. RecordAndPublish must keep the
// record only if publish succeeds, so a failed reminder is retried next run.
// sent is false when the reminder was already recorded; publish is not called.
type Ledger interface {
	RecordAndPublish(ctx context.Context, key SendKey, publish func() error) (sent bool, err error)
}

type Event struct {
	TaskID         string
	OrgID          string
	ProjectID      string
	Title          string
	ProjectName    string
	AssigneeUserID string
	Email          string
	DueDate        string
	Kind           Kind
	Timezone       string
	OccurredAt     time.Time
}

type Publisher interface {
	Publish(ctx context.Context, ev Event) error
}

type ProcessResult struct {
	Published int
	Skipped   int
}

// Process classifies candidates and publishes each reminder once.
func Process(ctx context.Context, nowUTC time.Time, candidates []Candidate, ledger Ledger, pub Publisher) (ProcessResult, error) {
	var out ProcessResult
	for _, c := range candidates {
		if c.AssigneeUserID == "" {
			continue
		}
		kind, ok := Classify(c.DueDate, TodayInZone(nowUTC, c.Timezone))
		if !ok {
			continue
		}
		tz := c.Timezone
		if tz == "" {
			tz = "UTC"
		}
		ev := Event{
			TaskID:         c.TaskID,
			OrgID:          c.OrgID,
			ProjectID:      c.ProjectID,
			Title:          c.Title,
			ProjectName:    c.ProjectName,
			AssigneeUserID: c.AssigneeUserID,
			Email:          c.Email,
			DueDate:        CivilDate(c.DueDate).Format("2006-01-02"),
			Kind:           kind,
			Timezone:       tz,
			OccurredAt:     nowUTC.UTC(),
		}
		sent, err := ledger.RecordAndPublish(ctx, SendKey{
			TaskID:         c.TaskID,
			OrgID:          c.OrgID,
			DueDate:        CivilDate(c.DueDate),
			Kind:           kind,
			AssigneeUserID: c.AssigneeUserID,
		}, func() error {
			if err := pub.Publish(ctx, ev); err != nil {
				return fmt.Errorf("publish: %w", err)
			}
			return nil
		})
		if err != nil {
			return out, fmt.Errorf("reminder: %w", err)
		}
		if !sent {
			out.Skipped++
			continue
		}
		out.Published++
	}
	return out, nil
}
