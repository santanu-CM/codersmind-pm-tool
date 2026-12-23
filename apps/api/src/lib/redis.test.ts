import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createRedisClient } from "./redis.js";

/** Accepts connections and answers +OK to every command: enough to connect and drop. */
async function startFakeRedis(port = 0) {
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined);
    socket.on("close", () => sockets.delete(socket));
    socket.on("data", (chunk) => {
      const commands = chunk.toString().match(/^\*\d+\r$/gm)?.length ?? 0;
      socket.write("+OK\r\n".repeat(commands));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        for (const socket of sockets) {
          socket.destroy();
        }
      }),
  };
}

async function waitFor(check: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) {
      throw new Error("timed out");
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("createRedisClient", () => {
  const cleanups: (() => void | Promise<void>)[] = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      await cleanup();
    }
  });

  async function connect() {
    const redis = await startFakeRedis();
    const messages: string[] = [];
    const client = createRedisClient(`redis://127.0.0.1:${redis.port}`, {
      error: (_details, message) => messages.push(message),
    });
    cleanups.push(() => {
      client.destroy();
    });
    await client.connect();
    return { redis, client, messages };
  }

  it("survives a dropped connection, logs it and reconnects", async () => {
    const { redis, client, messages } = await connect();
    // An EventEmitter with no "error" listener throws, which ends the process.
    expect(client.listenerCount("error")).toBeGreaterThan(0);

    await redis.stop();
    await waitFor(() => messages.includes("redis_connection_error"));

    const restarted = await startFakeRedis(redis.port);
    cleanups.push(() => restarted.stop());
    await waitFor(() => client.isReady);
    expect(await client.set("k", "v")).toBe("OK");
  });

  it("fails commands at once while disconnected instead of queueing them", async () => {
    const { redis, client } = await connect();
    expect(client.listenerCount("error")).toBeGreaterThan(0);
    await redis.stop();
    await waitFor(() => !client.isReady);

    const outcome = await Promise.race([
      client.set("k", "v").then(
        () => "resolved",
        () => "rejected",
      ),
      new Promise((resolve) => setTimeout(() => resolve("hung"), 500)),
    ]);
    expect(outcome).toBe("rejected");
  });
});
