package handler

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/codersmind/notification-service/internal/metrics"
	"github.com/codersmind/notification-service/internal/templates"
)

type fakeSender struct {
	err   error
	fails int
	calls int
	last  struct{ to, subject, body string }
}

func (f *fakeSender) Send(to, subject, body string) error {
	f.calls++
	f.last.to = to
	f.last.subject = subject
	f.last.body = body
	if f.fails > 0 {
		f.fails--
		return errSMTP
	}
	return f.err
}

var errSMTP = errString("smtp unavailable")

type errString string

func (e errString) Error() string { return string(e) }

func testHandler(t *testing.T, sender Sender) Handler {
	t.Helper()
	tmpl, err := templates.Load("../../templates/password_reset.txt", "../../templates/invite_created.txt")
	if err != nil {
		t.Fatal(err)
	}
	return Handler{
		Mailer:       sender,
		Templates:    tmpl,
		AppPublicURL: "http://localhost:5173",
		Metrics:      &metrics.Counters{},
		Now:          func() time.Time { return time.Date(2026, 9, 10, 12, 0, 0, 0, time.UTC) },
		Sleep:        func(time.Duration) {},
	}
}

func TestSkipsUnknownEvent(t *testing.T) {
	sender := &fakeSender{}
	h := testHandler(t, sender)
	if err := h.Handle([]byte(`{"name":"task_assigned","version":1,"occurredAt":"2026-09-10T12:00:00Z","payload":{}}`)); err != nil {
		t.Fatal(err)
	}
	if h.Metrics.Skipped.Load() != 1 {
		t.Fatalf("skipped=%d", h.Metrics.Skipped.Load())
	}
	if sender.calls != 0 {
		t.Fatalf("unexpected send calls=%d", sender.calls)
	}
}

func TestPasswordResetEmailDoesNotLogToken(t *testing.T) {
	var buf bytes.Buffer
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	sender := &fakeSender{}
	h := testHandler(t, sender)

	raw := `{"name":"password_reset_requested","version":1,"occurredAt":"2026-09-10T12:00:00Z","payload":{"userId":"user-1","email":"a@example.com","resetToken":"SECRET_RESET_TOKEN","expiresAt":"2026-09-10T13:00:00Z"}}`
	if err := h.Handle([]byte(raw)); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(sender.last.body, "SECRET_RESET_TOKEN") {
		t.Fatal("email body should include the reset token in the URL")
	}
	if strings.Contains(buf.String(), "SECRET_RESET_TOKEN") {
		t.Fatal("logs must not contain resetToken")
	}
	if strings.Contains(buf.String(), "a@example.com") {
		t.Fatal("logs must not contain email")
	}
	if !strings.Contains(buf.String(), `"userId":"user-1"`) {
		t.Fatal("expected userId in log")
	}
}

func TestInviteEmailDoesNotLogToken(t *testing.T) {
	var buf bytes.Buffer
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	sender := &fakeSender{}
	h := testHandler(t, sender)

	raw := `{"name":"invite_created","version":1,"occurredAt":"2026-09-10T12:00:00Z","payload":{"inviteId":"inv-1","orgId":"org-1","orgName":"Acme","email":"b@example.com","role":"admin","inviteToken":"SECRET_INVITE_TOKEN","expiresAt":"2026-09-13T12:00:00Z","invitedByUserId":"user-9"}}`
	if err := h.Handle([]byte(raw)); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(buf.String(), "SECRET_INVITE_TOKEN") {
		t.Fatal("logs must not contain inviteToken")
	}
	if !strings.Contains(sender.last.body, "SECRET_INVITE_TOKEN") {
		t.Fatal("email body should include the invite token")
	}
}

func TestSMTPRetryThenSucceeds(t *testing.T) {
	sender := &fakeSender{fails: 2}
	h := testHandler(t, sender)
	raw := `{"name":"password_reset_requested","version":1,"occurredAt":"2026-09-10T12:00:00Z","payload":{"userId":"user-1","email":"a@example.com","resetToken":"tok","expiresAt":"2026-09-10T13:00:00Z"}}`
	if err := h.Handle([]byte(raw)); err != nil {
		t.Fatal(err)
	}
	if sender.calls != 3 {
		t.Fatalf("calls=%d want 3", sender.calls)
	}
}

func TestDropsPasswordResetMissingEmailLoudly(t *testing.T) {
	var buf bytes.Buffer
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	sender := &fakeSender{}
	h := testHandler(t, sender)
	raw := `{"name":"password_reset_requested","version":1,"occurredAt":"2026-09-10T12:00:00Z","payload":{"orgId":"org-1","resetToken":"tok"}}`
	if err := h.Handle([]byte(raw)); err != nil {
		t.Fatal(err)
	}
	if sender.calls != 0 {
		t.Fatalf("unexpected send calls=%d", sender.calls)
	}
	if h.Metrics.Failed.Load() != 1 {
		t.Fatalf("failed=%d", h.Metrics.Failed.Load())
	}
	logs := buf.String()
	if !strings.Contains(logs, `"level":"ERROR"`) || !strings.Contains(logs, `"reason":"missing_email"`) {
		t.Fatalf("expected ERROR missing_email log, got %s", logs)
	}
}

func TestDropsInviteMissingEmailLoudly(t *testing.T) {
	var buf bytes.Buffer
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	sender := &fakeSender{}
	h := testHandler(t, sender)
	raw := `{"name":"invite_created","version":1,"occurredAt":"2026-09-10T12:00:00Z","payload":{"orgId":"org-1","inviteToken":"tok"}}`
	if err := h.Handle([]byte(raw)); err != nil {
		t.Fatal(err)
	}
	if sender.calls != 0 {
		t.Fatalf("unexpected send calls=%d", sender.calls)
	}
	if h.Metrics.Failed.Load() != 1 {
		t.Fatalf("failed=%d", h.Metrics.Failed.Load())
	}
	logs := buf.String()
	if !strings.Contains(logs, `"level":"ERROR"`) || !strings.Contains(logs, `"reason":"missing_email"`) {
		t.Fatalf("expected ERROR missing_email log, got %s", logs)
	}
}

func TestAcksInvalidJSONLoudly(t *testing.T) {
	var buf bytes.Buffer
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	sender := &fakeSender{}
	h := testHandler(t, sender)
	if err := h.Handle([]byte(`{name:due_date_reminder,payload:{}}`)); err != nil {
		t.Fatal(err)
	}
	if sender.calls != 0 {
		t.Fatalf("unexpected send calls=%d", sender.calls)
	}
	if h.Metrics.Failed.Load() != 1 {
		t.Fatalf("failed=%d", h.Metrics.Failed.Load())
	}
	logs := buf.String()
	if !strings.Contains(logs, `"level":"ERROR"`) || !strings.Contains(logs, `"reason":"malformed_json"`) {
		t.Fatalf("expected ERROR malformed_json log, got %s", logs)
	}
}
