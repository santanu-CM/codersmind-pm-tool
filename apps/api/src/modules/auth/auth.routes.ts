import type { FastifyInstance } from "fastify";
import { clientIpKey } from "../../plugins/rate-limit.js";
import { createAuthController } from "./auth.controller.js";
import type { AuthService } from "./auth.service.js";

const authRateLimit = {
  config: {
    rateLimit: {
      max: 10,
      timeWindow: "1 minute",
      keyGenerator: clientIpKey,
    },
  },
};

/**
 * Refresh runs on every page load and every 15 minutes per tab, and a whole
 * office can share one IP. The tokens are unguessable; this only stops floods.
 */
const sessionRateLimit = {
  config: { rateLimit: { ...authRateLimit.config.rateLimit, max: 300 } },
};

export async function registerAuthRoutes(
  app: FastifyInstance,
  service: AuthService,
): Promise<void> {
  const controller = createAuthController(service);

  app.post("/api/v1/auth/login", authRateLimit, (request, reply) =>
    controller.login(request, reply),
  );
  app.post("/api/v1/auth/refresh", sessionRateLimit, (request, reply) =>
    controller.refresh(request, reply),
  );
  app.post("/api/v1/auth/logout", sessionRateLimit, (request, reply) =>
    controller.logout(request, reply),
  );
  app.post("/api/v1/auth/password-reset/request", authRateLimit, (request, reply) =>
    controller.requestPasswordReset(request, reply),
  );
  app.post("/api/v1/auth/password-reset/confirm", authRateLimit, (request, reply) =>
    controller.confirmPasswordReset(request, reply),
  );
}
