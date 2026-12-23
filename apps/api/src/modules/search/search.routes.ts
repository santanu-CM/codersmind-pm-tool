import type { FastifyInstance } from "fastify";
import { AppError, ErrorCode } from "../../errors.js";
import type { createAuthGuards } from "../../plugins/auth-guards.js";
import { searchQuerySchema } from "./search.schemas.js";
import type { SearchService } from "./search.service.js";

type AuthGuards = ReturnType<typeof createAuthGuards>;

/**
 * Global search (Section 3f, DECISIONS.md 2026-11-28)
 *
 * JWT + requireOrgContext (org from X-Org-Id / JWT, like every route):
 *   GET /api/v1/search?q&scope=org|project&project_id&type&limit&offset
 *
 * Visibility: admin/manager — all org projects; member/client — only
 * projects with a project_members row. Tasks follow their project. People
 * are active org members (project members for scope=project). An invisible
 * project_id is PROJECT_NOT_FOUND (no existence leak).
 */
export async function registerSearchRoutes(
  app: FastifyInstance,
  service: SearchService,
  guards: AuthGuards,
): Promise<void> {
  const { authenticate, requireOrgContext } = guards;

  app.get(
    "/api/v1/search",
    {
      preHandler: [authenticate, requireOrgContext],
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const auth = request.authUser;
      const org = request.orgContext;
      if (!auth || !org) {
        throw new AppError(ErrorCode.AUTH_UNAUTHORIZED, "Authentication required", 401);
      }
      const query = searchQuerySchema.parse(request.query);
      const data = await service.search(
        { orgId: org.orgId, userId: auth.userId, role: org.role },
        query,
      );
      return reply.send({ success: true, data, error: null });
    },
  );
}
