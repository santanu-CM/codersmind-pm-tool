import Fastify from "fastify";
import { createClient } from "redis";
import type { AppConfig } from "./config.js";
import { systemClock, systemTokenGenerator } from "./lib/crypto.js";
import { prisma } from "./lib/prisma.js";
import { createRedisAuthEventPublisher } from "./modules/auth/auth.events.js";
import { createJwtSigner } from "./modules/auth/auth.jwt.js";
import { createPrismaAuthRepository } from "./modules/auth/auth.repository.js";
import { registerAuthRoutes } from "./modules/auth/auth.routes.js";
import { AuthService } from "./modules/auth/auth.service.js";
import { registerErrorHandler } from "./plugins/error-handler.js";
import { registerRateLimit } from "./plugins/rate-limit.js";

export async function buildApp(config: AppConfig) {
  const app = Fastify({
    logger: {
      level: config.nodeEnv === "production" ? "info" : "debug",
    },
  });

  await registerErrorHandler(app);
  await registerRateLimit(app);

  const redis = createClient({ url: config.redisUrl });
  await redis.connect();
  app.addHook("onClose", async () => {
    if (redis.isOpen) {
      await redis.quit();
    }
  });

  const service = new AuthService(
    createPrismaAuthRepository(prisma),
    createJwtSigner(config.jwtSecret, config.jwtExpiresIn),
    createRedisAuthEventPublisher(redis),
    systemClock,
    systemTokenGenerator,
    config,
  );

  await registerAuthRoutes(app, service);

  return app;
}
