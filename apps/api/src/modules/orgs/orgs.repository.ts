import type { InviteStatus, OrgRole, PrismaClient } from "@prisma/client";

export type OrgRecord = {
  id: string;
  name: string;
  slug: string;
  deletedAt: Date | null;
};

export type OrgMemberRecord = {
  orgId: string;
  userId: string;
  role: OrgRole;
  email: string;
  name: string;
};

export type InviteRecord = {
  id: string;
  orgId: string;
  email: string;
  role: OrgRole;
  tokenHash: string;
  expiresAt: Date;
  status: InviteStatus;
  invitedByUserId: string;
};

export type OrgUserRecord = {
  id: string;
  email: string;
  name: string;
  passwordHash: string | null;
  deletedAt: Date | null;
};

export type OrgRepository = {
  findOrgById: (id: string) => Promise<OrgRecord | null>;
  findOrgBySlug: (slug: string) => Promise<OrgRecord | null>;
  listOrgsByIds: (ids: string[]) => Promise<OrgRecord[]>;
  listMembers: (orgId: string) => Promise<OrgMemberRecord[]>;
  findMember: (orgId: string, userId: string) => Promise<{ orgId: string; userId: string; role: OrgRole } | null>;
  findUserByEmail: (email: string) => Promise<OrgUserRecord | null>;
  findPendingInvite: (orgId: string, email: string) => Promise<InviteRecord | null>;
  findInviteByTokenHash: (tokenHash: string) => Promise<InviteRecord | null>;
  listInvites: (orgId: string) => Promise<InviteRecord[]>;
  createOrgWithInvite: (input: {
    name: string;
    slug: string;
    email: string;
    role: OrgRole;
    tokenHash: string;
    expiresAt: Date;
    invitedByUserId: string;
  }) => Promise<{ org: OrgRecord; invite: InviteRecord }>;
  createInvite: (input: {
    orgId: string;
    email: string;
    role: OrgRole;
    tokenHash: string;
    expiresAt: Date;
    invitedByUserId: string;
  }) => Promise<InviteRecord>;
  writeAuditLog: (input: {
    orgId: string | null;
    actorUserId: string | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
  }) => Promise<void>;
  acceptInvite: (input: {
    inviteId: string;
    orgId: string;
    role: OrgRole;
    email: string;
    name: string;
    passwordHash: string | null;
    existingUserId: string | null;
    acceptedAt: Date;
  }) => Promise<{ userId: string }>;
};

export function createPrismaOrgRepository(prisma: PrismaClient): OrgRepository {
  return {
    async findOrgById(id) {
      return prisma.organization.findUnique({
        where: { id },
        select: { id: true, name: true, slug: true, deletedAt: true },
      });
    },

    async findOrgBySlug(slug) {
      return prisma.organization.findUnique({
        where: { slug },
        select: { id: true, name: true, slug: true, deletedAt: true },
      });
    },

    async listOrgsByIds(ids) {
      if (ids.length === 0) {
        return [];
      }
      return prisma.organization.findMany({
        where: { id: { in: ids }, deletedAt: null },
        select: { id: true, name: true, slug: true, deletedAt: true },
        orderBy: { name: "asc" },
      });
    },

    async listMembers(orgId) {
      const rows = await prisma.orgMember.findMany({
        where: { orgId },
        include: { user: { select: { email: true, name: true } } },
        orderBy: { createdAt: "asc" },
      });
      return rows.map((row) => ({
        orgId: row.orgId,
        userId: row.userId,
        role: row.role,
        email: row.user.email,
        name: row.user.name,
      }));
    },

    async findMember(orgId, userId) {
      return prisma.orgMember.findUnique({
        where: { orgId_userId: { orgId, userId } },
        select: { orgId: true, userId: true, role: true },
      });
    },

    async findUserByEmail(email) {
      return prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
        select: { id: true, email: true, name: true, passwordHash: true, deletedAt: true },
      });
    },

    async findPendingInvite(orgId, email) {
      return prisma.invite.findFirst({
        where: { orgId, email, status: "pending" },
      });
    },

    async findInviteByTokenHash(tokenHash) {
      return prisma.invite.findFirst({ where: { tokenHash } });
    },

    async listInvites(orgId) {
      return prisma.invite.findMany({
        where: { orgId },
        orderBy: { createdAt: "desc" },
      });
    },

    async createOrgWithInvite(input) {
      return prisma.$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: { name: input.name, slug: input.slug },
          select: { id: true, name: true, slug: true, deletedAt: true },
        });
        const invite = await tx.invite.create({
          data: {
            orgId: org.id,
            email: input.email,
            role: input.role,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
            invitedByUserId: input.invitedByUserId,
            status: "pending",
          },
        });
        return { org, invite };
      });
    },

    async createInvite(input) {
      return prisma.invite.create({
        data: {
          orgId: input.orgId,
          email: input.email,
          role: input.role,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          invitedByUserId: input.invitedByUserId,
          status: "pending",
        },
      });
    },

    async acceptInvite(input) {
      return prisma.$transaction(async (tx) => {
        let userId = input.existingUserId;
        if (!userId) {
          const created = await tx.user.create({
            data: {
              email: input.email,
              name: input.name,
              passwordHash: input.passwordHash ?? undefined,
            },
          });
          userId = created.id;
        } else if (input.passwordHash) {
          await tx.user.update({
            where: { id: userId },
            data: { passwordHash: input.passwordHash },
          });
        }

        await tx.orgMember.create({
          data: {
            orgId: input.orgId,
            userId,
            role: input.role,
          },
        });

        await tx.invite.update({
          where: { id: input.inviteId },
          data: { status: "accepted" },
        });

        return { userId };
      });
    },

    async writeAuditLog(input) {
      await prisma.auditLog.create({
        data: {
          orgId: input.orgId,
          actorUserId: input.actorUserId,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
        },
      });
    },
  };
}
