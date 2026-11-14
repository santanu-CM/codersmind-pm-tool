package config

import (
	"fmt"
	"os"
	"strconv"
)

// Values shipped in .env.example, docker-compose.yml and the API's code
// default. They are public, so a ticket signed with one can be forged by
// anyone; they are accepted only outside production.
var placeholderJWTSecrets = map[string]bool{
	"replace-me-before-running-api": true,
	"dev-only-change-me":            true,
}

const minProductionJWTSecretLength = 32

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
		RedisURL:     env("REDIS_URL", "redis://localhost:6380"),
		StreamKey:    env("EVENT_STREAM", "pm.events"),
		GroupName:    env("REALTIME_GROUP", "realtime-service"),
		ConsumerName: env("REALTIME_CONSUMER", "realtime-1"),
		// No code default: the secret must match the API's JWT_SECRET, so a
		// silent fallback either breaks every ticket or accepts forged ones.
		JWTSecret:          os.Getenv("JWT_SECRET"),
		NeverBroadcastFile: env("NEVER_BROADCAST_FILE", "never-broadcast.json"),
		MetricsAddr:        ":" + env("REALTIME_METRICS_PORT", "8083"),
	}
	if err := validateJWTSecret(cfg.JWTSecret, env("APP_ENV", "development")); err != nil {
		return Config{}, err
	}
	if _, err := strconv.Atoi(env("REALTIME_METRICS_PORT", "8083")); err != nil {
		return Config{}, fmt.Errorf("REALTIME_METRICS_PORT: %w", err)
	}
	return cfg, nil
}

func validateJWTSecret(secret, appEnv string) error {
	if secret == "" {
		return fmt.Errorf("JWT_SECRET is required (must match the API's JWT_SECRET)")
	}
	if appEnv != "production" {
		return nil
	}
	if placeholderJWTSecrets[secret] {
		return fmt.Errorf("JWT_SECRET is a placeholder value; set a real secret in production")
	}
	if len(secret) < minProductionJWTSecretLength {
		return fmt.Errorf("JWT_SECRET must be at least %d characters in production", minProductionJWTSecretLength)
	}
	return nil
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
