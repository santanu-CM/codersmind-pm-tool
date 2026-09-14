package mailer

import (
	"fmt"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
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
	var msg strings.Builder
	fmt.Fprintf(&msg, "From: %s\r\n", from)
	fmt.Fprintf(&msg, "To: %s\r\n", rcpt)
	fmt.Fprintf(&msg, "Subject: %s\r\n", subject)
	msg.WriteString("MIME-Version: 1.0\r\n")
	msg.WriteString("Content-Type: text/plain; charset=utf-8\r\n")
	msg.WriteString("\r\n")
	msg.WriteString(body)
	return smtp.SendMail(net.JoinHostPort(m.Host, m.Port), nil, from, []string{rcpt}, []byte(msg.String()))
}

func mailbox(raw string) (string, error) {
	addr, err := mail.ParseAddress(strings.TrimSpace(raw))
	if err != nil {
		return "", err
	}
	return addr.Address, nil
}
