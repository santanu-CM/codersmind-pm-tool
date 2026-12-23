import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { createJwtSigner } from "../modules/auth/auth.jwt.js";
import { registerAuthRoutes } from "../modules/auth/auth.routes.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import { registerOrgRoutes } from "../modules/orgs/orgs.routes.js";
import type { OrgService } from "../modules/orgs/orgs.service.js";
import type { createAuthGuards } from "./auth-guards.js";
import { registerErrorHandler } from "./error-handler.js";
import { parseRateLimitReply, RATE_LIMIT_KEY_PREFIX } from "./rate-limit-store.js";
import { registerRateLimit } from "./rate-limit.js";

/**
 * Stands in for Redis: runs the same INCR / first-hit-expiry logic the Lua
 * script performs, against a shared map, so two apps can share counters.
 */
class FakeRedis {
  counters = new Map<string, { count: number; expiresAt: number }>();
  calls: { key: string; windowMs: number }[] = [];
  failing = false;
  now = 1_000_000;

  eval = async (_script: string, options: { keys: string[]; arguments: string[] }) => {
    if (this.failing) {
      throw new Error("redis unavailable");
    }
    const key = options.keys[0];
    const windowMs = Number(options.arguments[0]);
    this.calls.push({ key, windowMs });
    const existing = this.counters.get(key);
    if (!existing || existing.expiresAt <= this.now) {
      this.counters.set(key, { count: 1, expiresAt: this.now + windowMs });
      return [1, windowMs];
    }
    existing.count += 1;
    return [existing.count, existing.expiresAt - this.now];
  };
}

async function build(redis: FakeRedis, warnings: string[] = []) {
  const app = Fastify();
  // Capture warnings the store logs through app.log.
  app.log.warn = ((_details: unknown, message?: string) => {
    if (message) {
      warnings.push(message);
    }
  }) as typeof app.log.warn;
  await registerErrorHandler(app);
  await registerRateLimit(app, { redis });
  const limited = { config: { rateLimit: { max: 2, timeWindow: "1 minute" } } };
  app.post("/login", limited, async () => ({ success: true, data: "login", error: null }));
  app.post("/reset", limited, async () => ({ success: true, data: "reset", error: null }));
  app.get("/open", async () => ({ success: true, data: "open", error: null }));
  return app;
}

const hit = (app: Awaited<ReturnType<typeof build>>, url: string, ip = "10.0.0.1") =>
  app.inject({ method: url === "/open" ? "GET" : "POST", url, remoteAddress: ip });

describe("parseRateLimitReply", () => {
  it("reads {current, ttl} and rejects anything else", () => {
    expect(parseRateLimitReply([3, 41000])).toEqual({ current: 3, ttl: 41000 });
    expect(() => parseRateLimitReply(null)).toThrow();
    expect(() => parseRateLimitReply([1])).toThrow();
    expect(() => parseRateLimitReply(["x", "y"])).toThrow();
  });
});

describe("Redis-backed rate limiting", () => {
  it("returns 429 RATE_LIMITED in the envelope once the route limit is exceeded", async () => {
    const redis = new FakeRedis();
    const app = await build(redis);

    expect((await hit(app, "/login")).statusCode).toBe(200);
    expect((await hit(app, "/login")).statusCode).toBe(200);
    const blocked = await hit(app, "/login");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({
      success: false,
      data: null,
      error: { code: "RATE_LIMITED", message: "Too many requests" },
    });
  });

  it("shares counters between two API instances", async () => {
    const redis = new FakeRedis();
    const first = await build(redis);
    const second = await build(redis);

    expect((await hit(first, "/login")).statusCode).toBe(200);
    expect((await hit(second, "/login")).statusCode).toBe(200);
    // Third request overall, on either instance, is over the limit of 2.
    expect((await hit(first, "/login")).statusCode).toBe(429);
    expect((await hit(second, "/login")).statusCode).toBe(429);
  });

  it("counts each route and each client separately", async () => {
    const redis = new FakeRedis();
    const app = await build(redis);

    await hit(app, "/login");
    await hit(app, "/login");
    expect((await hit(app, "/login")).statusCode).toBe(429);
    // A different route and a different client are unaffected.
    expect((await hit(app, "/reset")).statusCode).toBe(200);
    expect((await hit(app, "/login", "10.0.0.2")).statusCode).toBe(200);

    const keys = [...redis.counters.keys()];
    expect(keys.every((key) => key.startsWith(RATE_LIMIT_KEY_PREFIX))).toBe(true);
    expect(keys.some((key) => key.includes("POST/login") && key.endsWith("10.0.0.1"))).toBe(true);
    expect(keys.some((key) => key.includes("POST/reset") && key.endsWith("10.0.0.1"))).toBe(true);
    expect(keys.some((key) => key.includes("POST/login") && key.endsWith("10.0.0.2"))).toBe(true);
  });

  it("uses the route's window in milliseconds", async () => {
    const redis = new FakeRedis();
    const app = await build(redis);
    await hit(app, "/login");
    expect(redis.calls[0]?.windowMs).toBe(60_000);
  });

  it("allows the window to restart after it expires", async () => {
    const redis = new FakeRedis();
    const app = await build(redis);
    await hit(app, "/login");
    await hit(app, "/login");
    expect((await hit(app, "/login")).statusCode).toBe(429);
    redis.now += 60_001;
    expect((await hit(app, "/login")).statusCode).toBe(200);
  });

  it("does not touch routes without a rate limit", async () => {
    const redis = new FakeRedis();
    const app = await build(redis);
    for (let i = 0; i < 5; i += 1) {
      expect((await hit(app, "/open")).statusCode).toBe(200);
    }
    expect(redis.calls).toHaveLength(0);
  });

  it("lets requests through and logs when Redis is unavailable", async () => {
    const redis = new FakeRedis();
    const warnings: string[] = [];
    const app = await build(redis, warnings);
    redis.failing = true;

    for (let i = 0; i < 4; i += 1) {
      expect((await hit(app, "/login")).statusCode).toBe(200);
    }
    expect(warnings.filter((message) => message === "rate_limit_store_failed")).toHaveLength(4);
  });
});

describe("per-user limits", () => {
  const jwt = createJwtSigner("test-secret", "15m");
  const tokenFor = (sub: string, signer = jwt) =>
    signer.signAccessToken({ sub, orgId: null, isPlatformSuperAdmin: false });

  async function buildSignedIn() {
    const redis = new FakeRedis();
    const app = Fastify();
    await registerErrorHandler(app);
    await registerRateLimit(app, { redis, jwt });
    app.post(
      "/tasks",
      { config: { rateLimit: { max: 2, timeWindow: "1 minute" } } },
      async () => ({ success: true, data: null, error: null }),
    );
    const login = async () => ({ accessToken: "a", refreshToken: "r" });
    await registerAuthRoutes(app, { login } as unknown as AuthService);
    const post = async (url: string, token: string | null, ip = "10.0.0.1") =>
      (
        await app.inject({
          method: "POST",
          url,
          remoteAddress: ip,
          headers: token ? { authorization: `Bearer ${token}` } : {},
          payload: { email: "a@acme.example", password: "DevPassword123!" },
        })
      ).statusCode;
    return { redis, post };
  }

  it("gives two users behind one IP their own allowance", async () => {
    const { post } = await buildSignedIn();
    const [alice, bob] = [await tokenFor("alice"), await tokenFor("bob")];
    expect(await post("/tasks", alice)).toBe(200);
    expect(await post("/tasks", alice)).toBe(200);
    expect(await post("/tasks", alice)).toBe(429);
    expect(await post("/tasks", bob)).toBe(200);
  });

  it("follows a user across IPs and across refreshed tokens", async () => {
    const { post } = await buildSignedIn();
    expect(await post("/tasks", await tokenFor("alice"), "10.0.0.1")).toBe(200);
    expect(await post("/tasks", await tokenFor("alice"), "10.0.0.2")).toBe(200);
    expect(await post("/tasks", await tokenFor("alice"), "10.0.0.3")).toBe(429);
  });

  it("counts missing, malformed and forged tokens against the IP", async () => {
    const { post, redis } = await buildSignedIn();
    const forged = await tokenFor("victim", createJwtSigner("other-secret", "15m"));
    expect(await post("/tasks", forged)).toBe(200);
    expect(await post("/tasks", "garbage")).toBe(200);
    expect(await post("/tasks", null)).toBe(429);
    expect([...redis.counters.keys()].some((key) => key.includes("victim"))).toBe(false);
  });

  it("keeps login per IP even when requests carry valid tokens", async () => {
    const { post } = await buildSignedIn();
    for (let i = 0; i < 10; i += 1) {
      expect(await post("/api/v1/auth/login", await tokenFor(`user-${i}`))).toBe(200);
    }
    expect(await post("/api/v1/auth/login", await tokenFor("user-10"))).toBe(429);
    expect(await post("/api/v1/auth/login", null, "10.0.0.2")).toBe(200);
  });
});

describe("session and member routes are limited", () => {
  async function buildRoutes() {
    const redis = new FakeRedis();
    const app = Fastify();
    await registerErrorHandler(app);
    await registerRateLimit(app, { redis });
    await registerAuthRoutes(app, {
      refresh: async () => ({ accessToken: "a", refreshToken: "r" }),
      logout: async () => undefined,
      confirmPasswordReset: async () => undefined,
    } as unknown as AuthService);
    const pass = async () => undefined;
    await registerOrgRoutes(
      app,
      {} as OrgService,
      {
        authenticate: pass,
        requirePlatformSuperAdmin: pass,
        requireOrgContext: pass,
        requireOrgRoles: () => pass,
        requireSupportAccess: pass,
      } as unknown as ReturnType<typeof createAuthGuards>,
    );
    /** Requests allowed before the first 429. */
    const allowance = async (method: "POST" | "PATCH", url: string, payload: object) => {
      for (let i = 0; i <= 400; i += 1) {
        const response = await app.inject({ method, url, payload, remoteAddress: "10.0.0.1" });
        if (response.statusCode === 429) {
          return i;
        }
      }
      return Infinity;
    };
    return { allowance };
  }

  it("password reset confirm allows 10 a minute per IP, like the request", async () => {
    const { allowance } = await buildRoutes();
    const body = { token: "x".repeat(43), password: "DevPassword123!" };
    expect(await allowance("POST", "/api/v1/auth/password-reset/confirm", body)).toBe(10);
  });

  it("refresh and logout allow a whole office behind one IP", async () => {
    const { allowance } = await buildRoutes();
    const body = { refreshToken: "x".repeat(43) };
    expect(await allowance("POST", "/api/v1/auth/refresh", body)).toBe(300);
    expect(await allowance("POST", "/api/v1/auth/logout", body)).toBe(300);
  });

  it("deactivating members allows 30 a minute, like other writes", async () => {
    const { allowance } = await buildRoutes();
    const url =
      "/api/v1/orgs/00000000-0000-4000-8000-000000000001/members/00000000-0000-4000-8000-000000000002";
    expect(await allowance("PATCH", url, { disabled: true })).toBe(30);
  });
});

describe("in-memory fallback (no Redis passed)", () => {
  it("still enforces the limit within one process", async () => {
    const app = Fastify();
    await registerErrorHandler(app);
    await registerRateLimit(app);
    app.post("/login", { config: { rateLimit: { max: 1, timeWindow: "1 minute" } } }, async () => ({
      success: true,
      data: null,
      error: null,
    }));
    expect((await app.inject({ method: "POST", url: "/login" })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/login" })).statusCode).toBe(429);
  });
});
