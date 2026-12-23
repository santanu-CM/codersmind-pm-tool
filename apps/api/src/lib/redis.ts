import { createClient } from "redis";

export type RedisLogger = {
  error: (details: Record<string, unknown>, message: string) => void;
};

/**
 * node-redis emits "error" when a connection drops and then reconnects by
 * itself. With no listener, Node treats that event as fatal and the API exits.
 *
 * `disableOfflineQueue`: while disconnected, commands fail at once instead of
 * waiting for Redis to return. Otherwise every rate-limited request would hang
 * for the whole outage. `duplicate()` copies the options but not the listener,
 * so create each connection with this function.
 */
export function createRedisClient(url: string, log: RedisLogger) {
  const client = createClient({ url, disableOfflineQueue: true });
  client.on("error", (error: unknown) => {
    log.error({ err: error }, "redis_connection_error");
  });
  return client;
}
