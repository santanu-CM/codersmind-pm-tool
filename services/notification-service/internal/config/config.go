package config

import (
	"fmt"
	"os"
	"strconv"
)

type Config struct {
	RedisURL     string
	StreamKey    string
	GroupName    string
	ConsumerName string
	SMTPHost     string
	SMTPPort     string
	SMTPFrom     string
	AppPublicURL string
	MetricsAddr  string
}

func Load() (Config, error) {
	cfg := Config{
		RedisURL:     env("REDIS_URL", "redis://localhost:6379"),
		StreamKey:    env("EVENT_STREAM", "pm.events"),
		GroupName:    env("NOTIFICATION_GROUP", "notification-service"),
		ConsumerName: env("NOTIFICATION_CONSUMER", "notifier-1"),
		SMTPHost:     env("SMTP_HOST", "localhost"),
		SMTPPort:     env("SMTP_PORT", "1025"),
		SMTPFrom:     env("SMTP_FROM", "noreply@localhost"),
		AppPublicURL: env("APP_PUBLIC_URL", "http://localhost:5173"),
		MetricsAddr:  ":" + env("NOTIFICATION_METRICS_PORT", "8081"),
	}
	if _, err := strconv.Atoi(cfg.SMTPPort); err != nil {
		return Config{}, fmt.Errorf("SMTP_PORT: %w", err)
	}
	return cfg, nil
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
