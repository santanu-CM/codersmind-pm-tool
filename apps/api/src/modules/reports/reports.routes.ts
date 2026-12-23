import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { AppError, ErrorCode } from "../../errors.js";
import type { createAuthGuards } from "../../plugins/auth-guards.js";
import {
  reportsBaseQuerySchema,
  reportsOrgParamsSchema,
  reportsTimeQuerySchema,
  reportsTodayQuerySchema,
} from "./reports.schemas.js";
import type { ReportsService } from "./reports.service.js";

type AuthGuards = ReturnType<typeof createAuthGuards>;

function caller(request: FastifyRequest) {
  if (!request.authUser) {
    throw new AppError(ErrorCode.AUTH_UNAUTHORIZED, "Authentication required", 401);
  }
  if (!request.orgContext) {
    throw new AppError(ErrorCode.ORG_CONTEXT_REQUIRED, "Organization context is required", 400);
  }
  reportsOrgParamsSchema.parse(request.params);
  return {
    orgId: request.orgContext.orgId,
    userId: request.authUser.userId,
    role: request.orgContext.role,
  };
}

function ok(reply: FastifyReply, data: unknown) {
  return reply.send({ success: true, data, error: null });
}

/**
 * Section 5 fixed reports (no report builder). Any org role; results are
 * limited to projects the caller can see. `?projectId=` scopes to one project
 * (404 PROJECT_NOT_FOUND when not visible).
 *
 *   GET /api/v1/orgs/:orgId/reports/completion-rate
 *   GET /api/v1/orgs/:orgId/reports/overdue-tasks?today=YYYY-MM-DD
 *   GET /api/v1/orgs/:orgId/reports/time-by-project?month=YYYY-MM
 *   GET /api/v1/orgs/:orgId/reports/time-by-user?month=YYYY-MM
 *   GET /api/v1/orgs/:orgId/reports/tasks-by-status
 */
export async function registerReportRoutes(
  app: FastifyInstance,
  service: ReportsService,
  guards: AuthGuards,
): Promise<void> {
  const preHandler = [guards.authenticate, guards.requireOrgContext];
  const base = "/api/v1/orgs/:orgId/reports";

  app.get(`${base}/completion-rate`, { preHandler }, async (request, reply) => {
    const query = reportsBaseQuerySchema.parse(request.query);
    return ok(reply, await service.completionRate({ ...caller(request), ...query }));
  });
  app.get(`${base}/overdue-tasks`, { preHandler }, async (request, reply) => {
    const query = reportsTodayQuerySchema.parse(request.query);
    return ok(reply, await service.overdueTasks({ ...caller(request), ...query }));
  });
  app.get(`${base}/time-by-project`, { preHandler }, async (request, reply) => {
    const query = reportsTimeQuerySchema.parse(request.query);
    return ok(reply, await service.timeByProject({ ...caller(request), ...query }));
  });
  app.get(`${base}/time-by-user`, { preHandler }, async (request, reply) => {
    const query = reportsTimeQuerySchema.parse(request.query);
    return ok(reply, await service.timeByUser({ ...caller(request), ...query }));
  });
  app.get(`${base}/tasks-by-status`, { preHandler }, async (request, reply) => {
    const query = reportsBaseQuerySchema.parse(request.query);
    return ok(reply, await service.tasksByStatus({ ...caller(request), ...query }));
  });
}
