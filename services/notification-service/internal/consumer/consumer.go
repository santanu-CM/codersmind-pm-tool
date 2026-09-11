package consumer

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/codersmind/notification-service/internal/handler"
	"github.com/redis/go-redis/v9"
)

type Consumer struct {
	Redis    *redis.Client
	Stream   string
	Group    string
	Name     string
	Handler  handler.Handler
}

func (c Consumer) EnsureGroup(ctx context.Context) error {
	err := c.Redis.XGroupCreateMkStream(ctx, c.Stream, c.Group, "$").Err()
	if err != nil && !strings.Contains(err.Error(), "BUSYGROUP") {
		return err
	}
	return nil
}

func (c Consumer) Run(ctx context.Context) error {
	if err := c.EnsureGroup(ctx); err != nil {
		return err
	}
	slog.Info("consumer_started", "stream", c.Stream, "group", c.Group, "consumer", c.Name)

	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := c.read(ctx, "0", 0); err != nil && !errors.Is(err, context.Canceled) {
			slog.Error("consumer_pending_read_failed", "err", err.Error())
		}
		if err := c.read(ctx, ">", 5*time.Second); err != nil && !errors.Is(err, context.Canceled) {
			slog.Error("consumer_read_failed", "err", err.Error())
			time.Sleep(time.Second)
		}
	}
}

func (c Consumer) read(ctx context.Context, id string, block time.Duration) error {
	args := &redis.XReadGroupArgs{
		Group:    c.Group,
		Consumer: c.Name,
		Streams:  []string{c.Stream, id},
		Count:    10,
		Block:    block,
	}
	streams, err := c.Redis.XReadGroup(ctx, args).Result()
	if err == redis.Nil {
		return nil
	}
	if err != nil {
		return err
	}
	for _, stream := range streams {
		for _, msg := range stream.Messages {
			c.handleMessage(ctx, msg)
		}
	}
	return nil
}

func (c Consumer) handleMessage(ctx context.Context, msg redis.XMessage) {
	raw, _ := msg.Values["data"].(string)
	if raw == "" {
		slog.Error("event_missing_data", "id", msg.ID)
		_ = c.Redis.XAck(ctx, c.Stream, c.Group, msg.ID).Err()
		return
	}
	if err := c.Handler.Handle([]byte(raw)); err != nil {
		slog.Error("event_handle_failed", "id", msg.ID, "err", err.Error())
		return
	}
	if err := c.Redis.XAck(ctx, c.Stream, c.Group, msg.ID).Err(); err != nil {
		slog.Error("event_ack_failed", "id", msg.ID, "err", err.Error())
	}
}
