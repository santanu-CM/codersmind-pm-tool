package handler

import (
	"encoding/json"
	"log/slog"
	"net/url"
	"strings"
	"text/template"
	"time"

	"github.com/codersmind/notification-service/internal/metrics"
	"github.com/codersmind/notification-service/internal/templates"
)

type Sender interface {
	Send(to, subject, body string) error
}

type Envelope struct {
	Name       string          `json:"name"`
	Version    int             `json:"version"`
	OccurredAt string          `json:"occurredAt"`
	Payload    json.RawMessage `json:"payload"`
}

type passwordResetPayload struct {
	UserID     string `json:"userId"`
	Email      string `json:"email"`
	ResetToken string `json:"resetToken"`
	ExpiresAt  string `json:"expiresAt"`
}

type inviteCreatedPayload struct {
	InviteID       string `json:"inviteId"`
	OrgID          string `json:"orgId"`
	OrgName        string `json:"orgName"`
	Email          string `json:"email"`
	InviteeName    string `json:"inviteeName"`
	Role           string `json:"role"`
	InviteToken    string `json:"inviteToken"`
	ExpiresAt      string `json:"expiresAt"`
	InvitedByUserID string `json:"invitedByUserId"`
}

type Handler struct {
	Mailer       Sender
	Templates    *template.Template
	AppPublicURL string
	Metrics      *metrics.Counters
	Now          func() time.Time
	Sleep        func(time.Duration)
}

func (h Handler) Handle(raw []byte) error {
	var env Envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		// Permanent: poison JSON will never become valid. Return nil so the consumer ACKs.
		h.Metrics.Failed.Add(1)
		slog.Error("event_dropped", "reason", "malformed_json", "err", err.Error())
		return nil
	}
	h.Metrics.Processed.Add(1)

	switch env.Name {
	case "password_reset_requested":
		return h.handlePasswordReset(env.Payload)
	case "invite_created":
		return h.handleInviteCreated(env.Payload)
	default:
		h.Metrics.Skipped.Add(1)
		slog.Info("event_skipped", "name", env.Name)
		return nil
	}
}

func (h Handler) handlePasswordReset(raw json.RawMessage) error {
	var payload passwordResetPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		h.Metrics.Failed.Add(1)
		slog.Error("event_dropped", "name", "password_reset_requested", "reason", "malformed_payload", "err", err.Error())
		return nil
	}
	if strings.TrimSpace(payload.Email) == "" {
		h.Metrics.Failed.Add(1)
		slog.Error("event_dropped", "name", "password_reset_requested", "reason", "missing_email", "userId", payload.UserID)
		return nil
	}
	rendered, err := templates.RenderPasswordReset(h.Templates, templates.PasswordResetData{
		ResetURL:  h.link("/reset-password", payload.ResetToken),
		ExpiresAt: payload.ExpiresAt,
	})
	if err != nil {
		return err
	}
	if err := h.sendWithRetry(payload.Email, rendered); err != nil {
		h.Metrics.Failed.Add(1)
		slog.Error("password_reset_email_failed", "userId", payload.UserID, "occurredAt", h.now().UTC().Format(time.RFC3339))
		return err
	}
	h.Metrics.Sent.Add(1)
	slog.Info("password_reset_email_sent", "userId", payload.UserID, "occurredAt", h.now().UTC().Format(time.RFC3339))
	return nil
}

func (h Handler) handleInviteCreated(raw json.RawMessage) error {
	var payload inviteCreatedPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		h.Metrics.Failed.Add(1)
		slog.Error("event_dropped", "name", "invite_created", "reason", "malformed_payload", "err", err.Error())
		return nil
	}
	if strings.TrimSpace(payload.Email) == "" {
		h.Metrics.Failed.Add(1)
		slog.Error("event_dropped", "name", "invite_created", "reason", "missing_email", "inviteId", payload.InviteID, "orgId", payload.OrgID)
		return nil
	}
	rendered, err := templates.RenderInviteCreated(h.Templates, templates.InviteCreatedData{
		OrgName:   payload.OrgName,
		Role:      payload.Role,
		InviteURL: h.link("/invite/accept", payload.InviteToken),
		ExpiresAt: payload.ExpiresAt,
	})
	if err != nil {
		return err
	}
	if err := h.sendWithRetry(payload.Email, rendered); err != nil {
		h.Metrics.Failed.Add(1)
		slog.Error("invite_email_failed", "inviteId", payload.InviteID, "orgId", payload.OrgID, "occurredAt", h.now().UTC().Format(time.RFC3339))
		return err
	}
	h.Metrics.Sent.Add(1)
	slog.Info("invite_email_sent", "inviteId", payload.InviteID, "orgId", payload.OrgID, "occurredAt", h.now().UTC().Format(time.RFC3339))
	return nil
}

func (h Handler) sendWithRetry(to string, rendered templates.Rendered) error {
	sleep := h.Sleep
	if sleep == nil {
		sleep = time.Sleep
	}
	var err error
	for attempt := 1; attempt <= 3; attempt++ {
		err = h.Mailer.Send(to, rendered.Subject, rendered.Body)
		if err == nil {
			return nil
		}
		if attempt < 3 {
			sleep(time.Duration(200*(1<<uint(attempt-1))) * time.Millisecond)
		}
	}
	return err
}

func (h Handler) link(path, token string) string {
	base := strings.TrimRight(h.AppPublicURL, "/")
	return base + path + "?token=" + url.QueryEscape(token)
}

func (h Handler) now() time.Time {
	if h.Now != nil {
		return h.Now()
	}
	return time.Now().UTC()
}
