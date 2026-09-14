package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/codersmind/notification-service/internal/config"
	"github.com/codersmind/notification-service/internal/consumer"
	"github.com/codersmind/notification-service/internal/handler"
	"github.com/codersmind/notification-service/internal/mailer"
	"github.com/codersmind/notification-service/internal/metrics"
	"github.com/codersmind/notification-service/internal/templates"
	"github.com/redis/go-redis/v9"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))

	cfg, err := config.Load()
	if err != nil {
		slog.Error("config_invalid", "err", err.Error())
		os.Exit(1)
	}

	tmpl, err := templates.Load("templates/password_reset.txt", "templates/invite_created.txt")
	if err != nil {
		slog.Error("templates_load_failed", "err", err.Error())
		os.Exit(1)
	}

	opt, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		slog.Error("redis_url_invalid", "err", err.Error())
		os.Exit(1)
	}
	rdb := redis.NewClient(opt)
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := pingRedis(ctx, rdb); err != nil {
		slog.Error("redis_ping_failed", "err", err.Error())
		os.Exit(1)
	}

	counters := &metrics.Counters{}
	mux := http.NewServeMux()
	mux.Handle("/metrics", counters.Handler())
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})
	server := &http.Server{Addr: cfg.MetricsAddr, Handler: mux}
	go func() {
		slog.Info("metrics_listen", "addr", cfg.MetricsAddr)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("metrics_server_failed", "err", err.Error())
		}
	}()

	c := consumer.Consumer{
		Redis:  rdb,
		Stream: cfg.StreamKey,
		Group:  cfg.GroupName,
		Name:   cfg.ConsumerName,
		Handler: handler.Handler{
			Mailer: mailer.Mailer{
				Host: cfg.SMTPHost,
				Port: cfg.SMTPPort,
				From: cfg.SMTPFrom,
			},
			Templates:    tmpl,
			AppPublicURL: cfg.AppPublicURL,
			Metrics:      counters,
		},
	}

	errCh := make(chan error, 1)
	go func() {
		errCh <- c.Run(ctx)
	}()

	select {
	case <-ctx.Done():
	case err := <-errCh:
		if err != nil && err != context.Canceled {
			slog.Error("consumer_stopped", "err", err.Error())
		}
	}

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer shutdownCancel()
	_ = server.Shutdown(shutdownCtx)
	_ = rdb.Close()
	slog.Info("notification_service_stopped")
}

func pingRedis(ctx context.Context, rdb *redis.Client) error {
	delay := 200 * time.Millisecond
	var last error
	for attempt := 1; attempt <= 8; attempt++ {
		last = rdb.Ping(ctx).Err()
		if last == nil {
			if attempt > 1 {
				slog.Info("redis_ready", "attempt", attempt)
			}
			return nil
		}
		slog.Info("redis_ping_retry", "attempt", attempt, "err", last.Error())
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay):
		}
		if delay < 2*time.Second {
			delay *= 2
		}
	}
	return last
}
