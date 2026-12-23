package config

import (
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/codersmind/job-service/internal/jobs/cleanup"
	"github.com/codersmind/job-service/internal/objectstore"
)

type Config struct {
	RedisURL      string
	StreamKey     string
	DatabaseURL   string
	MetricsAddr   string
	CronSpec      string
	StaleRunAfter time.Duration
	RunOnStart    bool

	// file_cleanup (DECISIONS.md 2026-11-28)
	CleanupCronSpec string
	Cleanup         cleanup.Config
	Storage         objectstore.Config // Endpoint or Bucket empty → file_cleanup is skipped
}

// Lower bounds: drafts must outlive a long-open composer; keyless objects
// must outlive the 15m presigned PUT window plus a slow `complete`.
const (
	MinDraftAge  = 24 * time.Hour
	MinObjectAge = time.Hour
)

func Load() (Config, error) {
	staleDur, err := duration("JOB_STALE_RUN_AFTER", "10m")
	if err != nil {
		return Config{}, err
	}
	draftAge, err := duration("FILE_CLEANUP_DRAFT_MIN_AGE", "168h")
	if err != nil {
		return Config{}, err
	}
	objectAge, err := duration("FILE_CLEANUP_OBJECT_MIN_AGE", "24h")
	if err != nil {
		return Config{}, err
	}
	if draftAge < MinDraftAge {
		return Config{}, fmt.Errorf("FILE_CLEANUP_DRAFT_MIN_AGE must be at least %s", MinDraftAge)
	}
	if objectAge < MinObjectAge {
		return Config{}, fmt.Errorf("FILE_CLEANUP_OBJECT_MIN_AGE must be at least %s", MinObjectAge)
	}
	batch, err := positiveInt("FILE_CLEANUP_BATCH_SIZE", "200")
	if err != nil {
		return Config{}, err
	}
	maxDeletes, err := positiveInt("FILE_CLEANUP_MAX_DELETES", "2000")
	if err != nil {
		return Config{}, err
	}
	cfg := Config{
		RedisURL:      env("REDIS_URL", "redis://localhost:6380"),
		StreamKey:     env("EVENT_STREAM", "pm.events"),
		DatabaseURL:   env("DATABASE_URL", "postgres://pmtool:pmtool@localhost:5433/pmtool"),
		MetricsAddr:   ":" + env("JOB_METRICS_PORT", "8082"),
		CronSpec:      env("JOB_CRON_SPEC", "*/15 * * * *"),
		StaleRunAfter: staleDur,
		RunOnStart:    env("JOB_RUN_ON_START", "true") != "false",

		CleanupCronSpec: env("FILE_CLEANUP_CRON_SPEC", "30 3 * * *"),
		Cleanup: cleanup.Config{
			DryRun:       env("FILE_CLEANUP_DRY_RUN", "true") != "false",
			DraftMinAge:  draftAge,
			ObjectMinAge: objectAge,
			BatchSize:    batch,
			MaxDeletes:   maxDeletes,
		},
		Storage: objectstore.Config{
			Endpoint:       os.Getenv("R2_ENDPOINT"),
			AccessKeyID:    os.Getenv("R2_ACCESS_KEY_ID"),
			SecretKey:      os.Getenv("R2_SECRET_ACCESS_KEY"),
			Bucket:         os.Getenv("R2_BUCKET"),
			Region:         env("R2_REGION", "auto"),
			ForcePathStyle: env("R2_FORCE_PATH_STYLE", "false") == "true",
		},
	}
	if cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL is required")
	}
	if _, err := strconv.Atoi(env("JOB_METRICS_PORT", "8082")); err != nil {
		return Config{}, fmt.Errorf("JOB_METRICS_PORT: %w", err)
	}
	return cfg, nil
}

func (c Config) StorageConfigured() bool {
	return c.Storage.Endpoint != "" && c.Storage.Bucket != ""
}

func duration(key, fallback string) (time.Duration, error) {
	d, err := time.ParseDuration(env(key, fallback))
	if err != nil {
		return 0, fmt.Errorf("%s: %w", key, err)
	}
	return d, nil
}

func positiveInt(key, fallback string) (int, error) {
	n, err := strconv.Atoi(env(key, fallback))
	if err != nil || n <= 0 {
		return 0, fmt.Errorf("%s must be a positive integer", key)
	}
	return n, nil
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
