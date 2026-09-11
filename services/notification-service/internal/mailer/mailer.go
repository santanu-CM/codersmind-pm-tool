package mailer

import (
	"fmt"
	"net"
	"net/smtp"
	"strings"
)

type Mailer struct {
	Host string
	Port string
	From string
}

func (m Mailer) Send(to, subject, body string) error {
	var msg strings.Builder
	fmt.Fprintf(&msg, "From: %s\r\n", m.From)
	fmt.Fprintf(&msg, "To: %s\r\n", to)
	fmt.Fprintf(&msg, "Subject: %s\r\n", subject)
	msg.WriteString("MIME-Version: 1.0\r\n")
	msg.WriteString("Content-Type: text/plain; charset=utf-8\r\n")
	msg.WriteString("\r\n")
	msg.WriteString(body)
	return smtp.SendMail(net.JoinHostPort(m.Host, m.Port), nil, m.From, []string{to}, []byte(msg.String()))
}
