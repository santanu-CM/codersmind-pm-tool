package config

import (
	"fmt"
	"os"
	"strconv"
)

type Config struct {
	RedisURL       string
	StreamKey      string
	GroupName      string
	ConsumerName   string
	SMTPHost       string
	SMTPPort       string
	SMTPFrom       string
	AppPublicURL   string
	MetricsAddr    string
	SMTPDailyLimit int64
}

func Load() (Config, error) {
	limit, err := strconv.ParseInt(env("SMTP_DAILY_LIMIT", "1800"), 10, 64)
	if err != nil || limit < 1 {
		return Config{}, fmt.Errorf("SMTP_DAILY_LIMIT must be a positive integer")
	}
	cfg := Config{
		RedisURL:       env("REDIS_URL", "redis://localhost:6380"),
		StreamKey:      env("EVENT_STREAM", "pm.events"),
		GroupName:      env("NOTIFICATION_GROUP", "notification-service"),
		ConsumerName:   env("NOTIFICATION_CONSUMER", "notifier-1"),
		SMTPHost:       env("SMTP_HOST", "localhost"),
		SMTPPort:       env("SMTP_PORT", "1025"),
		SMTPFrom:       env("SMTP_FROM", "noreply@localhost"),
		AppPublicURL:   env("APP_PUBLIC_URL", "http://localhost:5173"),
		MetricsAddr:    ":" + env("NOTIFICATION_METRICS_PORT", "8081"),
		SMTPDailyLimit: limit,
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
