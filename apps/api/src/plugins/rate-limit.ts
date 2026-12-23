import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { JwtSigner } from "../modules/auth/auth.jwt.js";
import { bearerToken } from "./auth-guards.js";
import { createRedisRateLimitStore } from "./rate-limit-store.js";

type RateLimitRedis = Parameters<typeof createRedisRateLimitStore>[0];

/** For public routes (login, password reset, invite accept): ignores any token sent. */
export function clientIpKey(request: FastifyRequest): string {
  return `ip:${request.ip}`;
}

/**
 * Signed-in requests are counted per user, so people behind one office IP do
 * not share an allowance. This runs before the auth guards, so the token is
 * verified here: a missing, expired or forged one counts against the IP and
 * cannot be used to get a fresh allowance or to use up another user's.
 */
function createUserOrIpKey(jwt: Pick<JwtSigner, "verifyAccessToken">) {
  return async (request: FastifyRequest): Promise<string> => {
    const token = bearerToken(request);
    if (token) {
      try {
        return `user:${(await jwt.verifyAccessToken(token)).sub}`;
      } catch {
        // Not a valid session: fall through to the IP.
      }
    }
    return clientIpKey(request);
  };
}

/**
 * Registers per-route rate limiting (routes opt in with `config.rateLimit`).
 *
 * With `redis`, counters are shared by every API instance. Without it (unit
 * tests) they are in-memory and per-process.
 *
 * `skipOnError`: if Redis cannot be reached the request is allowed and the
 * failure is logged (`rate_limit_store_failed`). A Redis outage must not take
 * login and every write endpoint down with it.
 */
export async function registerRateLimit(
  app: FastifyInstance,
  options: { redis?: RateLimitRedis; jwt?: Pick<JwtSigner, "verifyAccessToken"> } = {},
): Promise<void> {
  const base = {
    global: false,
    max: 10,
    timeWindow: "1 minute",
    keyGenerator: options.jwt ? createUserOrIpKey(options.jwt) : clientIpKey,
  };
  if (!options.redis) {
    await app.register(rateLimit, base);
    return;
  }
  const store = createRedisRateLimitStore(options.redis, {
    warn: (details, message) => app.log.warn(details, message),
  });
  await app.register(rateLimit, { ...base, store, skipOnError: true });
}
