import type { OrgRole, PrismaClient } from "@prisma/client";

export type AuthOrgMembership = {
  orgId: string;
  role: OrgRole;
};

export type AuthUserRecord = {
  id: string;
  email: string;
  name: string;
  timezone: string;
  passwordHash: string | null;
  deletedAt: Date | null;
  isPlatformSuperAdmin: boolean;
  orgs: AuthOrgMembership[];
};

export type RefreshTokenRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type PasswordResetRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
};

export type AuthRepository = {
  findUserByEmail: (email: string) => Promise<AuthUserRecord | null>;
  findUserById: (id: string) => Promise<AuthUserRecord | null>;
  createRefreshToken: (input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }) => Promise<void>;
  findRefreshTokenByHash: (tokenHash: string) => Promise<RefreshTokenRecord | null>;
  /** False (and nothing written) when the old token was already revoked. */
  rotateRefreshToken: (input: {
    oldId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    revokedAt: Date;
  }) => Promise<boolean>;
  revokeRefreshToken: (id: string, revokedAt: Date) => Promise<void>;
  createPasswordResetToken: (input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }) => Promise<void>;
  findPasswordResetByHash: (tokenHash: string) => Promise<PasswordResetRecord | null>;
  /**
   * Also cancels the user's other unused reset tokens. False (and nothing
   * written) when this token was already used or cancelled.
   */
  completePasswordReset: (input: {
    resetId: string;
    userId: string;
    passwordHash: string;
    usedAt: Date;
  }) => Promise<boolean>;
};

function toAuthUser(user: {
  id: string;
  email: string;
  name: string;
  timezone: string;
  passwordHash: string | null;
  deletedAt: Date | null;
  platformSuperAdmin: { userId: string } | null;
  orgMembers: { orgId: string; role: OrgRole }[];
}): AuthUserRecord {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    timezone: user.timezone,
    passwordHash: user.passwordHash,
    deletedAt: user.deletedAt,
    isPlatformSuperAdmin: user.platformSuperAdmin !== null,
    orgs: user.orgMembers.map((member) => ({ orgId: member.orgId, role: member.role })),
  };
}

/** Active memberships only — disabled org_members are excluded from auth. */
const userInclude = {
  platformSuperAdmin: true,
  orgMembers: {
    where: { disabledAt: null },
    select: { orgId: true, role: true },
  },
} as const;

export function createPrismaAuthRepository(prisma: PrismaClient): AuthRepository {
  return {
    async findUserByEmail(email: string): Promise<AuthUserRecord | null> {
      // `include` would run the membership queries only when the user exists,
      // which makes login measurably slower for real accounts.
      const byEmail = { email: { equals: email, mode: "insensitive" as const } };
      const [user, orgMembers, superAdmins] = await Promise.all([
        prisma.user.findFirst({ where: byEmail }),
        prisma.orgMember.findMany({
          where: { ...userInclude.orgMembers.where, user: byEmail },
          select: { ...userInclude.orgMembers.select, userId: true },
        }),
        prisma.platformSuperAdmin.findMany({ where: { user: byEmail }, select: { userId: true } }),
      ]);
      if (!user) {
        return null;
      }
      return toAuthUser({
        ...user,
        platformSuperAdmin: superAdmins.find((row) => row.userId === user.id) ?? null,
        orgMembers: orgMembers.filter((row) => row.userId === user.id),
      });
    },

    async findUserById(id: string): Promise<AuthUserRecord | null> {
      const user = await prisma.user.findUnique({
        where: { id },
        include: userInclude,
      });
      return user ? toAuthUser(user) : null;
    },

    async createRefreshToken(input): Promise<void> {
      await prisma.refreshToken.create({
        data: {
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
        },
      });
    },

    async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
      return prisma.refreshToken.findFirst({
        where: { tokenHash },
      });
    },

    async rotateRefreshToken(input): Promise<boolean> {
      return prisma.$transaction(async (tx) => {
        // The condition makes this a claim: of several concurrent requests
        // holding the same token, only one updates the row.
        const claimed = await tx.refreshToken.updateMany({
          where: { id: input.oldId, revokedAt: null },
          data: { revokedAt: input.revokedAt },
        });
        if (claimed.count === 0) {
          return false;
        }
        await tx.refreshToken.create({
          data: {
            userId: input.userId,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
          },
        });
        return true;
      });
    },

    async revokeRefreshToken(id: string, revokedAt: Date): Promise<void> {
      await prisma.refreshToken.update({
        where: { id },
        data: { revokedAt },
      });
    },

    async createPasswordResetToken(input): Promise<void> {
      await prisma.passwordResetToken.create({
        data: {
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
        },
      });
    },

    async findPasswordResetByHash(tokenHash: string): Promise<PasswordResetRecord | null> {
      return prisma.passwordResetToken.findFirst({
        where: { tokenHash },
      });
    },

    async completePasswordReset(input): Promise<boolean> {
      return prisma.$transaction(async (tx) => {
        // One reset per user at a time: two of their links used at once would
        // otherwise cancel each other in opposite order and deadlock.
        await tx.$queryRaw`
          SELECT id FROM users WHERE id = ${input.userId}::uuid FOR NO KEY UPDATE
        `;
        const stillValid = { usedAt: null, expiresAt: { gt: input.usedAt } };
        const claimed = await tx.passwordResetToken.updateMany({
          where: { id: input.resetId, ...stillValid },
          data: { usedAt: input.usedAt },
        });
        if (claimed.count === 0) {
          return false;
        }
        // Expired as of their creation, not of now: a simultaneous reset may have
        // read its clock slightly earlier and would still accept them.
        await tx.$executeRaw`
          UPDATE password_reset_tokens
          SET expires_at = created_at, updated_at = now()
          WHERE user_id = ${input.userId}::uuid AND used_at IS NULL
            AND expires_at > ${input.usedAt}::timestamptz
        `;
        await tx.user.update({
          where: { id: input.userId },
          data: { passwordHash: input.passwordHash },
        });
        await tx.refreshToken.updateMany({
          where: { userId: input.userId, revokedAt: null },
          data: { revokedAt: input.usedAt },
        });
        return true;
      });
    },
  };
}
