import type { InviteStatus, OrgRole, PrismaClient } from "@prisma/client";
import { writeAuditLog, type AuditWriteInput } from "../../lib/audit.js";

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
  disabledAt: Date | null;
};

export type OrgMemberRow = {
  orgId: string;
  userId: string;
  role: OrgRole;
  disabledAt: Date | null;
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
  invitedByName: string;
  createdAt: Date;
};

export type OrgUserRecord = {
  id: string;
  email: string;
  name: string;
  passwordHash: string | null;
  deletedAt: Date | null;
};

export type PageQuery = {
  limit: number;
  offset: number;
  q: string;
};

export type InvitePageQuery = PageQuery & {
  status?: InviteStatus;
  /** Used to treat overdue pending invites as expired for filter/status semantics. */
  now: Date;
};

export type PageResult<T> = {
  rows: T[];
  total: number;
};

export type OrgRepository = {
  findOrgById: (id: string) => Promise<OrgRecord | null>;
  findOrgBySlug: (slug: string) => Promise<OrgRecord | null>;
  listOrgsByIds: (ids: string[]) => Promise<OrgRecord[]>;
  listMembersPage: (orgId: string, query: PageQuery) => Promise<PageResult<OrgMemberRecord>>;
  listMembersForExport: (orgId: string, q: string, max: number) => Promise<OrgMemberRecord[]>;
  findMember: (orgId: string, userId: string) => Promise<OrgMemberRow | null>;
  countActiveAdmins: (orgId: string) => Promise<number>;
  setMemberDisabledAt: (
    orgId: string,
    userId: string,
    disabledAt: Date | null,
  ) => Promise<OrgMemberRow>;
  findUserByEmail: (email: string) => Promise<OrgUserRecord | null>;
  findPendingInvite: (orgId: string, email: string) => Promise<InviteRecord | null>;
  findInviteByTokenHash: (tokenHash: string) => Promise<InviteRecord | null>;
  listInvitesPage: (orgId: string, query: InvitePageQuery) => Promise<PageResult<InviteRecord>>;
  /** `publish` runs inside the transaction; if it throws, nothing is saved. */
  createOrgWithInvite: (
    input: {
      name: string;
      slug: string;
      email: string;
      role: OrgRole;
      tokenHash: string;
      expiresAt: Date;
      invitedByUserId: string;
    },
    publish: (created: { org: OrgRecord; invite: InviteRecord }) => Promise<void>,
  ) => Promise<{ org: OrgRecord; invite: InviteRecord }>;
  /** `publish` runs inside the transaction; if it throws, nothing is saved. */
  createInvite: (
    input: {
      orgId: string;
      email: string;
      role: OrgRole;
      tokenHash: string;
      expiresAt: Date;
      invitedByUserId: string;
    },
    publish: (invite: InviteRecord) => Promise<void>,
  ) => Promise<InviteRecord>;
  findInvite: (orgId: string, inviteId: string) => Promise<InviteRecord | null>;
  /**
   * Replaces the token of an invite that is still pending at `now`; null (and
   * nothing saved) otherwise. `publish` runs inside the transaction.
   */
  resendInvite: (
    input: {
      orgId: string;
      inviteId: string;
      tokenHash: string;
      expiresAt: Date;
      now: Date;
      audit: AuditWriteInput;
    },
    publish: (invite: InviteRecord) => Promise<void>,
  ) => Promise<InviteRecord | null>;
  /** Null (and nothing saved) when the invite is no longer pending at `now`. */
  revokeInvite: (input: {
    orgId: string;
    inviteId: string;
    now: Date;
    audit: AuditWriteInput;
  }) => Promise<InviteRecord | null>;
  writeAuditLog: (input: AuditWriteInput) => Promise<void>;
  /** Null (and nothing saved) when the invite or its link stopped being valid. */
  acceptInvite: (input: {
    inviteId: string;
    tokenHash: string;
    orgId: string;
    role: OrgRole;
    email: string;
    name: string;
    /** Used only when a new user row is created; existing users keep theirs. */
    timezone?: string;
    passwordHash: string | null;
    existingUserId: string | null;
    acceptedAt: Date;
  }) => Promise<{ userId: string } | null>;
};

const inviteInvitedByInclude = {
  invitedBy: { select: { name: true } },
} as const;

type InviteRow = {
  id: string;
  orgId: string;
  email: string;
  role: OrgRole;
  tokenHash: string;
  expiresAt: Date;
  status: InviteStatus;
  invitedByUserId: string;
  createdAt: Date;
  invitedBy: { name: string };
};

function toInviteRecord(row: InviteRow): InviteRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    email: row.email,
    role: row.role,
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt,
    status: row.status,
    invitedByUserId: row.invitedByUserId,
    invitedByName: row.invitedBy.name,
    createdAt: row.createdAt,
  };
}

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

    async listMembersPage(orgId, query) {
      const q = query.q.trim();
      const where = {
        orgId,
        ...(q
          ? {
              OR: [
                { user: { name: { contains: q, mode: "insensitive" as const } } },
                { user: { email: { contains: q, mode: "insensitive" as const } } },
              ],
            }
          : {}),
      };
      const [total, rows] = await Promise.all([
        prisma.orgMember.count({ where }),
        prisma.orgMember.findMany({
          where,
          include: { user: { select: { email: true, name: true } } },
          orderBy: { createdAt: "asc" },
          skip: query.offset,
          take: query.limit,
        }),
      ]);
      return {
        total,
        rows: rows.map((row) => ({
          orgId: row.orgId,
          userId: row.userId,
          role: row.role,
          email: row.user.email,
          name: row.user.name,
          disabledAt: row.disabledAt,
        })),
      };
    },

    async listMembersForExport(orgId, q, max) {
      const needle = q.trim();
      const where = {
        orgId,
        ...(needle
          ? {
              OR: [
                { user: { name: { contains: needle, mode: "insensitive" as const } } },
                { user: { email: { contains: needle, mode: "insensitive" as const } } },
              ],
            }
          : {}),
      };
      const rows = await prisma.orgMember.findMany({
        where,
        include: { user: { select: { email: true, name: true } } },
        orderBy: { createdAt: "asc" },
        take: max + 1,
      });
      return rows.map((row) => ({
        orgId: row.orgId,
        userId: row.userId,
        role: row.role,
        email: row.user.email,
        name: row.user.name,
        disabledAt: row.disabledAt,
      }));
    },

    async findMember(orgId, userId) {
      return prisma.orgMember.findUnique({
        where: { orgId_userId: { orgId, userId } },
        select: { orgId: true, userId: true, role: true, disabledAt: true },
      });
    },

    async countActiveAdmins(orgId) {
      return prisma.orgMember.count({
        where: { orgId, role: "admin", disabledAt: null },
      });
    },

    async setMemberDisabledAt(orgId, userId, disabledAt) {
      return prisma.orgMember.update({
        where: { orgId_userId: { orgId, userId } },
        data: { disabledAt },
        select: { orgId: true, userId: true, role: true, disabledAt: true },
      });
    },

    async findUserByEmail(email) {
      return prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
        select: { id: true, email: true, name: true, passwordHash: true, deletedAt: true },
      });
    },

    async findPendingInvite(orgId, email) {
      const row = await prisma.invite.findFirst({
        where: { orgId, email, status: "pending" },
        // Latest-expiring first: the service ignores an expired row, so it must
        // see a still-valid invite if one exists alongside older expired ones.
        orderBy: { expiresAt: "desc" },
        include: inviteInvitedByInclude,
      });
      return row ? toInviteRecord(row) : null;
    },

    async findInviteByTokenHash(tokenHash) {
      const row = await prisma.invite.findFirst({
        where: { tokenHash },
        include: inviteInvitedByInclude,
      });
      return row ? toInviteRecord(row) : null;
    },

    async listInvitesPage(orgId, query) {
      const q = query.q.trim();
      const emailFilter = q ? { email: { contains: q, mode: "insensitive" as const } } : {};
      let statusWhere: Record<string, unknown> = {};
      if (query.status === "pending") {
        statusWhere = { status: "pending", expiresAt: { gt: query.now } };
      } else if (query.status === "expired") {
        statusWhere = {
          OR: [{ status: "expired" }, { status: "pending", expiresAt: { lte: query.now } }],
        };
      } else if (query.status) {
        statusWhere = { status: query.status };
      }
      const where = {
        orgId,
        ...emailFilter,
        ...statusWhere,
      };
      const [total, rows] = await Promise.all([
        prisma.invite.count({ where }),
        prisma.invite.findMany({
          where,
          include: inviteInvitedByInclude,
          orderBy: { createdAt: "desc" },
          skip: query.offset,
          take: query.limit,
        }),
      ]);
      return { total, rows: rows.map(toInviteRecord) };
    },

    async createOrgWithInvite(input, publish) {
      return prisma.$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: { name: input.name, slug: input.slug },
          select: { id: true, name: true, slug: true, deletedAt: true },
        });
        await tx.projectStatus.createMany({
          data: [
            { orgId: org.id, name: "Active", position: 0 },
            { orgId: org.id, name: "On Hold", position: 1 },
            { orgId: org.id, name: "Completed", position: 2 },
          ],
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
          include: inviteInvitedByInclude,
        });
        const created = { org, invite: toInviteRecord(invite) };
        await publish(created);
        return created;
      });
    },

    async createInvite(input, publish) {
      return prisma.$transaction(async (tx) => {
        const row = await tx.invite.create({
          data: {
            orgId: input.orgId,
            email: input.email,
            role: input.role,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
            invitedByUserId: input.invitedByUserId,
            status: "pending",
          },
          include: inviteInvitedByInclude,
        });
        const invite = toInviteRecord(row);
        await publish(invite);
        return invite;
      });
    },

    async findInvite(orgId, inviteId) {
      const row = await prisma.invite.findFirst({
        where: { id: inviteId, orgId },
        include: inviteInvitedByInclude,
      });
      return row ? toInviteRecord(row) : null;
    },

    async resendInvite(input, publish) {
      return prisma.$transaction(async (tx) => {
        const changed = await tx.invite.updateMany({
          where: {
            id: input.inviteId,
            orgId: input.orgId,
            status: "pending",
            expiresAt: { gt: input.now },
          },
          data: { tokenHash: input.tokenHash, expiresAt: input.expiresAt },
        });
        if (changed.count === 0) {
          return null;
        }
        const row = await tx.invite.findFirstOrThrow({
          where: { id: input.inviteId, orgId: input.orgId },
          include: inviteInvitedByInclude,
        });
        await writeAuditLog(tx, input.audit);
        const invite = toInviteRecord(row);
        await publish(invite);
        return invite;
      });
    },

    async revokeInvite(input) {
      return prisma.$transaction(async (tx) => {
        const changed = await tx.invite.updateMany({
          where: {
            id: input.inviteId,
            orgId: input.orgId,
            status: "pending",
            expiresAt: { gt: input.now },
          },
          data: { status: "revoked" },
        });
        if (changed.count === 0) {
          return null;
        }
        await writeAuditLog(tx, input.audit);
        const row = await tx.invite.findFirstOrThrow({
          where: { id: input.inviteId, orgId: input.orgId },
          include: inviteInvitedByInclude,
        });
        return toInviteRecord(row);
      });
    },

    async acceptInvite(input) {
      return prisma.$transaction(async (tx) => {
        // Claimed first, so a simultaneous cancel, resend or second accept
        // either wins outright or finds the invite already accepted.
        const claimed = await tx.invite.updateMany({
          where: {
            id: input.inviteId,
            tokenHash: input.tokenHash,
            status: "pending",
            expiresAt: { gt: input.acceptedAt },
          },
          data: { status: "accepted" },
        });
        if (claimed.count === 0) {
          return null;
        }

        let userId = input.existingUserId;
        if (!userId) {
          const created = await tx.user.create({
            data: {
              email: input.email,
              name: input.name,
              timezone: input.timezone ?? undefined,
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

        return { userId };
      });
    },

    async writeAuditLog(input) {
      await writeAuditLog(prisma, input);
    },
  };
}
