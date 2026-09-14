package config

import (
	"fmt"
	"os"
	"strconv"
)

type Config struct {
	RedisURL           string
	StreamKey          string
	GroupName          string
	ConsumerName       string
	JWTSecret          string
	NeverBroadcastFile string
	MetricsAddr        string
}

func Load() (Config, error) {
	cfg := Config{
		RedisURL:           env("REDIS_URL", "redis://localhost:6380"),
		StreamKey:          env("EVENT_STREAM", "pm.events"),
		GroupName:          env("REALTIME_GROUP", "realtime-service"),
		ConsumerName:       env("REALTIME_CONSUMER", "realtime-1"),
		JWTSecret:          env("JWT_SECRET", "replace-me-before-running-api"),
		NeverBroadcastFile: env("NEVER_BROADCAST_FILE", "never-broadcast.json"),
		MetricsAddr:        ":" + env("REALTIME_METRICS_PORT", "8083"),
	}
	if cfg.JWTSecret == "" {
		return Config{}, fmt.Errorf("JWT_SECRET is required")
	}
	if _, err := strconv.Atoi(env("REALTIME_METRICS_PORT", "8083")); err != nil {
		return Config{}, fmt.Errorf("REALTIME_METRICS_PORT: %w", err)
	}
	return cfg, nil
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
