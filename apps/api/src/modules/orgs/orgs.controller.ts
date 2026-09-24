import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError, ErrorCode } from "../../errors.js";
import type { OrgService } from "./orgs.service.js";
import {
  acceptInviteBodySchema,
  createOrgInviteBodySchema,
  createPlatformOrgBodySchema,
  setMemberDisabledBodySchema,
} from "./orgs.schemas.js";

function ok(reply: FastifyReply, data: unknown) {
  return reply.send({ success: true, data, error: null });
}

function requireAuth(request: FastifyRequest) {
  if (!request.authUser) {
    throw new AppError(ErrorCode.AUTH_UNAUTHORIZED, "Authentication required", 401);
  }
  return request.authUser;
}

function requireOrg(request: FastifyRequest) {
  if (!request.orgContext) {
    throw new AppError(ErrorCode.ORG_CONTEXT_REQUIRED, "Organization context is required", 400);
  }
  return request.orgContext;
}

function requireSupport(request: FastifyRequest) {
  if (!request.supportContext) {
    throw new AppError(ErrorCode.AUTH_FORBIDDEN, "Support access required", 403);
  }
  return request.supportContext;
}

export function createOrgController(service: OrgService) {
  return {
    async listMyOrgs(request: FastifyRequest, reply: FastifyReply) {
      const auth = requireAuth(request);
      const data = await service.listMyOrgs(auth.memberships);
      return ok(reply, { organizations: data });
    },

    async getOrg(request: FastifyRequest, reply: FastifyReply) {
      const org = requireOrg(request);
      const data = await service.getOrg(org.orgId, org.role);
      return ok(reply, data);
    },

    async listMembers(request: FastifyRequest, reply: FastifyReply) {
      const org = requireOrg(request);
      const members = await service.listMembers(org.orgId);
      return ok(reply, { members });
    },

    async setMemberDisabled(request: FastifyRequest, reply: FastifyReply) {
      const auth = requireAuth(request);
      const org = requireOrg(request);
      const params = request.params as { userId?: string };
      if (typeof params.userId !== "string" || params.userId === "") {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "userId is required", 400);
      }
      const body = setMemberDisabledBodySchema.parse(request.body);
      const member = await service.setMemberDisabled({
        actorUserId: auth.userId,
        actorRole: org.role,
        orgId: org.orgId,
        targetUserId: params.userId,
        disabled: body.disabled,
      });
      return ok(reply, { member });
    },

    async listInvites(request: FastifyRequest, reply: FastifyReply) {
      const org = requireOrg(request);
      const invites = await service.listInvites(org.orgId);
      return ok(reply, { invites });
    },

    async createPlatformOrg(request: FastifyRequest, reply: FastifyReply) {
      const auth = requireAuth(request);
      const body = createPlatformOrgBodySchema.parse(request.body);
      const data = await service.createOrgWithFirstAdmin({
        actorUserId: auth.userId,
        name: body.name,
        slug: body.slug,
        adminEmail: body.adminEmail,
        adminName: body.adminName,
      });
      return reply.status(201).send({ success: true, data, error: null });
    },

    async createOrgInvite(request: FastifyRequest, reply: FastifyReply) {
      const auth = requireAuth(request);
      const org = requireOrg(request);
      const body = createOrgInviteBodySchema.parse(request.body);
      const data = await service.inviteUser({
        actorUserId: auth.userId,
        actorRole: org.role,
        orgId: org.orgId,
        email: body.email,
        role: body.role,
        bodyOrgId: body.orgId,
      });
      return reply.status(201).send({ success: true, data, error: null });
    },

    async supportGetOrg(request: FastifyRequest, reply: FastifyReply) {
      const support = requireSupport(request);
      const data = await service.getOrg(support.orgId);
      return ok(reply, data);
    },

    async supportListMembers(request: FastifyRequest, reply: FastifyReply) {
      const support = requireSupport(request);
      const members = await service.listMembers(support.orgId);
      return ok(reply, { members });
    },

    async supportListInvites(request: FastifyRequest, reply: FastifyReply) {
      const support = requireSupport(request);
      const invites = await service.listInvites(support.orgId);
      return ok(reply, { invites });
    },

    async acceptInvite(request: FastifyRequest, reply: FastifyReply) {
      const body = acceptInviteBodySchema.parse(request.body);
      const data = await service.acceptInvite({
        token: body.token,
        name: body.name,
        password: body.password,
        bodyOrgId: body.orgId,
      });
      return ok(reply, data);
    },
  };
}
