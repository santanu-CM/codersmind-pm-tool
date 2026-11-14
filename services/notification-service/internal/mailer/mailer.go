package mailer

import (
	"fmt"
	"mime"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
	"unicode"
)

type Mailer struct {
	Host string
	Port string
	From string
}

func (m Mailer) Send(to, subject, body string) error {
	rcpt, err := mailbox(to)
	if err != nil {
		return fmt.Errorf("smtp to: %w", err)
	}
	from, err := mailbox(m.From)
	if err != nil {
		return fmt.Errorf("smtp from: %w", err)
	}
	msg := BuildMessage(from, rcpt, subject, body, time.Now().UTC())
	return smtp.SendMail(net.JoinHostPort(m.Host, m.Port), nil, from, []string{rcpt}, msg)
}

// BuildMessage assembles the RFC 5322 message. from and to must already be
// bare addresses from mailbox(). The subject is built from user-controlled
// text (task, project, organization and discussion titles, author names), so
// it is sanitized here: a line break in it would otherwise let the author add
// headers or replace the body.
func BuildMessage(from, to, subject, body string, now time.Time) []byte {
	var msg strings.Builder
	fmt.Fprintf(&msg, "From: %s\r\n", from)
	fmt.Fprintf(&msg, "To: %s\r\n", to)
	fmt.Fprintf(&msg, "Subject: %s\r\n", EncodeSubject(subject))
	fmt.Fprintf(&msg, "Date: %s\r\n", now.UTC().Format(time.RFC1123Z))
	msg.WriteString("MIME-Version: 1.0\r\n")
	msg.WriteString("Content-Type: text/plain; charset=utf-8\r\n")
	msg.WriteString("\r\n")
	msg.WriteString(body)
	return []byte(msg.String())
}

// EncodeSubject collapses line breaks and other control characters to single
// spaces and RFC 2047-encodes non-ASCII text, so the result is always exactly
// one header line.
func EncodeSubject(subject string) string {
	return mime.QEncoding.Encode("utf-8", SanitizeHeaderValue(subject))
}

// SanitizeHeaderValue replaces every control character (including CR and LF)
// with a space and collapses runs of whitespace.
func SanitizeHeaderValue(value string) string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == ' ' || r == ' ' {
			return ' '
		}
		return r
	}, value)
	return strings.Join(strings.Fields(cleaned), " ")
}

func mailbox(raw string) (string, error) {
	addr, err := mail.ParseAddress(strings.TrimSpace(raw))
	if err != nil {
		return "", err
	}
	if strings.ContainsAny(addr.Address, "\r\n") {
		return "", fmt.Errorf("address contains a line break")
	}
	return addr.Address, nil
}
