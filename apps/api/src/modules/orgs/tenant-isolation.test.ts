import { afterEach, describe, expect, it } from "vitest";
import Fastify from "fastify";
import type { InviteStatus, OrgRole } from "@prisma/client";
import { ErrorCode } from "../../errors.js";
import { hashToken, type Clock, type TokenGenerator } from "../../lib/crypto.js";
import type { AuthRepository, AuthUserRecord } from "../auth/auth.repository.js";
import { createJwtSigner } from "../auth/auth.jwt.js";
import { noopAuthEventPublisher } from "../auth/auth.events.js";
import { AuthService } from "../auth/auth.service.js";
import { registerAuthRoutes } from "../auth/auth.routes.js";
import { createAuthGuards, SUPPORT_ACCESS_ACTION } from "../../plugins/auth-guards.js";
import { registerErrorHandler } from "../../plugins/error-handler.js";
import { noopOrgEventPublisher } from "./orgs.events.js";
import type {
  InviteRecord,
  OrgMemberRecord,
  OrgRecord,
  OrgRepository,
  OrgUserRecord,
} from "./orgs.repository.js";
import { registerOrgRoutes } from "./orgs.routes.js";
import { OrgService } from "./orgs.service.js";

const NOW = new Date("2026-09-10T12:00:00.000Z");
const ORG_A = "00000000-0000-4000-8000-000000000011";
const ORG_B = "00000000-0000-4000-8000-000000000012";
const ADMIN_A = "00000000-0000-4000-8000-000000000002";
const ADMIN_B = "00000000-0000-4000-8000-000000000004";
const SUPER = "00000000-0000-4000-8000-000000000001";
const INVITE_A_TOKEN = "invite-org-a-raw";

type AuditRow = {
  orgId: string | null;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
};

class IsolationStore implements AuthRepository, OrgRepository {
  users: AuthUserRecord[] = [];
  orgs: OrgRecord[] = [];
  members: OrgMemberRecord[] = [];
  invites: InviteRecord[] = [];
  audits: AuditRow[] = [];
  private inviteSeq = 0;
  private userSeq = 200;

  async findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    return (
      this.users.find((user) => user.email.toLowerCase() === email.toLowerCase()) ?? null
    );
  }

  async findUserById(id: string): Promise<AuthUserRecord | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async createRefreshToken(): Promise<void> {}
  async findRefreshTokenByHash() {
    return null;
  }
  async rotateRefreshToken(): Promise<void> {}
  async revokeRefreshToken(): Promise<void> {}
  async createPasswordResetToken(): Promise<void> {}
  async findPasswordResetByHash() {
    return null;
  }
  async completePasswordReset(): Promise<void> {}

  async findOrgById(id: string) {
    return this.orgs.find((org) => org.id === id) ?? null;
  }

  async findOrgBySlug(slug: string) {
    return this.orgs.find((org) => org.slug === slug) ?? null;
  }

  async listOrgsByIds(ids: string[]) {
    return this.orgs.filter((org) => ids.includes(org.id) && !org.deletedAt);
  }

  async listMembers(orgId: string) {
    return this.members.filter((row) => row.orgId === orgId);
  }

  async findMember(orgId: string, userId: string) {
    const row = this.members.find((member) => member.orgId === orgId && member.userId === userId);
    return row ? { orgId: row.orgId, userId: row.userId, role: row.role } : null;
  }

  async findPendingInvite(orgId: string, email: string) {
    return (
      this.invites.find(
        (invite) => invite.orgId === orgId && invite.email === email && invite.status === "pending",
      ) ?? null
    );
  }

  async findInviteByTokenHash(tokenHash: string) {
    return this.invites.find((invite) => invite.tokenHash === tokenHash) ?? null;
  }

  async listInvites(orgId: string) {
    return this.invites.filter((invite) => invite.orgId === orgId);
  }

  async createOrgWithInvite(input: {
    name: string;
    slug: string;
    email: string;
    role: OrgRole;
    tokenHash: string;
    expiresAt: Date;
    invitedByUserId: string;
  }) {
    const org: OrgRecord = {
      id: `00000000-0000-4000-8000-0000000003${String(++this.inviteSeq).padStart(2, "0")}`,
      name: input.name,
      slug: input.slug,
      deletedAt: null,
    };
    this.orgs.push(org);
    const invite = await this.createInvite({
      orgId: org.id,
      email: input.email,
      role: input.role,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      invitedByUserId: input.invitedByUserId,
    });
    return { org, invite };
  }

  async createInvite(input: {
    orgId: string;
    email: string;
    role: OrgRole;
    tokenHash: string;
    expiresAt: Date;
    invitedByUserId: string;
  }) {
    this.inviteSeq += 1;
    const invite: InviteRecord = {
      id: `00000000-0000-4000-8000-0000000004${String(this.inviteSeq).padStart(2, "0")}`,
      orgId: input.orgId,
      email: input.email,
      role: input.role,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      status: "pending",
      invitedByUserId: input.invitedByUserId,
    };
    this.invites.push(invite);
    return invite;
  }

  async acceptInvite(input: {
    inviteId: string;
    orgId: string;
    role: OrgRole;
    email: string;
    name: string;
    passwordHash: string | null;
    existingUserId: string | null;
    acceptedAt: Date;
  }) {
    let userId = input.existingUserId;
    if (!userId) {
      this.userSeq += 1;
      userId = `00000000-0000-4000-8000-0000000005${String(this.userSeq).padStart(2, "0")}`;
      this.users.push({
        id: userId,
        email: input.email,
        name: input.name,
        timezone: "UTC",
        passwordHash: input.passwordHash,
        deletedAt: null,
        isPlatformSuperAdmin: false,
        orgs: [{ orgId: input.orgId, role: input.role }],
      });
    } else {
      const user = this.users.find((row) => row.id === userId);
      if (user) {
        if (input.passwordHash) {
          user.passwordHash = input.passwordHash;
        }
        user.orgs.push({ orgId: input.orgId, role: input.role });
      }
    }

    const existingUser = this.users.find((row) => row.id === userId);
    this.members.push({
      orgId: input.orgId,
      userId,
      role: input.role,
      email: input.email,
      name: existingUser?.name ?? input.name,
    });

    const invite = this.invites.find((row) => row.id === input.inviteId);
    if (invite) {
      invite.status = "accepted" as InviteStatus;
    }
    return { userId };
  }

  async writeAuditLog(input: AuditRow) {
    this.audits.push(input);
  }

  asOrgUser(user: AuthUserRecord): OrgUserRecord {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      passwordHash: user.passwordHash,
      deletedAt: user.deletedAt,
    };
  }
}

function seedUser(input: {
  id: string;
  email: string;
  name: string;
  isPlatformSuperAdmin?: boolean;
  orgs: { orgId: string; role: OrgRole }[];
}): AuthUserRecord {
  return {
    id: input.id,
    email: input.email,
    name: input.name,
    timezone: "UTC",
    passwordHash: "hashed",
    deletedAt: null,
    isPlatformSuperAdmin: input.isPlatformSuperAdmin === true,
    orgs: input.orgs,
  };
}

function createClock(): Clock {
  return { now: () => new Date(NOW.getTime()) };
}

function createTokens(sequence: string[]): TokenGenerator {
  const values = [...sequence];
  return {
    randomToken: () => {
      const next = values.shift();
      if (!next) {
        throw new Error("token sequence exhausted");
      }
      return next;
    },
  };
}

async function createHarness() {
  const store = new IsolationStore();
  store.orgs.push(
    { id: ORG_A, name: "Acme", slug: "acme", deletedAt: null },
    { id: ORG_B, name: "Globex", slug: "globex", deletedAt: null },
  );

  const adminA = seedUser({
    id: ADMIN_A,
    email: "admin-a@acme.example",
    name: "Acme Admin",
    orgs: [{ orgId: ORG_A, role: "admin" }],
  });
  const adminB = seedUser({
    id: ADMIN_B,
    email: "admin-b@globex.example",
    name: "Globex Admin",
    orgs: [{ orgId: ORG_B, role: "admin" }],
  });
  const superAdmin = seedUser({
    id: SUPER,
    email: "platform@codersmind.local",
    name: "Platform Super Admin",
    isPlatformSuperAdmin: true,
    orgs: [],
  });
  store.users.push(adminA, adminB, superAdmin);
  store.members.push(
    { orgId: ORG_A, userId: ADMIN_A, role: "admin", email: adminA.email, name: adminA.name },
    { orgId: ORG_B, userId: ADMIN_B, role: "admin", email: adminB.email, name: adminB.name },
  );
  store.invites.push({
    id: "00000000-0000-4000-8000-000000000041",
    orgId: ORG_A,
    email: "new-member@acme.example",
    role: "member",
    tokenHash: hashToken(INVITE_A_TOKEN),
    expiresAt: new Date("2026-09-13T12:00:00.000Z"),
    status: "pending",
    invitedByUserId: ADMIN_A,
  });

  const jwt = createJwtSigner("isolation-secret", "15m");
  const config = {
    refreshTokenExpiresIn: "7d",
    passwordResetExpiresIn: "1h",
    inviteExpiresIn: "72h",
    bcryptCost: 4,
  };

  const authService = new AuthService(
    store,
    jwt,
    noopAuthEventPublisher,
    createClock(),
    createTokens(["refresh-1"]),
    config,
  );
  const orgService = new OrgService(
    store,
    noopOrgEventPublisher,
    createClock(),
    createTokens(["invite-created-1"]),
    config,
  );
  const guards = createAuthGuards({ jwt, authRepo: store, orgRepo: store });

  const app = Fastify({ logger: false });
  await registerErrorHandler(app);
  await registerAuthRoutes(app, authService);
  await registerOrgRoutes(app, orgService, guards);

  const token = async (user: AuthUserRecord) =>
    jwt.signAccessToken({
      sub: user.id,
      orgId: user.orgs.length === 1 ? user.orgs[0].orgId : null,
      isPlatformSuperAdmin: user.isPlatformSuperAdmin,
    });

  return {
    app,
    store,
    adminA,
    adminB,
    superAdmin,
    tokenA: await token(adminA),
    tokenB: await token(adminB),
    tokenSuper: await token(superAdmin),
  };
}

function errorCode(body: unknown): string | undefined {
  if (!body || typeof body !== "object" || !("error" in body)) {
    return undefined;
  }
  const error = (body as { error?: { code?: string } }).error;
  return error?.code;
}

describe("tenant isolation (Section 3d)", () => {
  let harness: Awaited<ReturnType<typeof createHarness>>;

  afterEach(async () => {
    if (harness) {
      await harness.app.close();
    }
  });

  it("rejects Org A admin viewing Org B", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "GET",
      url: `/api/v1/orgs/${ORG_B}`,
      headers: { authorization: `Bearer ${harness.tokenA}` },
    });
    expect(res.statusCode).toBe(403);
    expect([ErrorCode.ORG_ID_MISMATCH, ErrorCode.ORG_ACCESS_DENIED]).toContain(errorCode(res.json()));
  });

  it("rejects Org A admin listing Org B members", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "GET",
      url: `/api/v1/orgs/${ORG_B}/members`,
      headers: { authorization: `Bearer ${harness.tokenA}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it("rejects Org A admin creating an invite on Org B", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "POST",
      url: `/api/v1/orgs/${ORG_B}/invites`,
      headers: {
        authorization: `Bearer ${harness.tokenA}`,
        "content-type": "application/json",
      },
      payload: { email: "evil@example.com", role: "member" },
    });
    expect(res.statusCode).toBe(403);
    expect(harness.store.invites.filter((row) => row.orgId === ORG_B)).toHaveLength(0);
  });

  it("rejects a regular org admin creating an organization", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "POST",
      url: "/api/v1/platform/orgs",
      headers: {
        authorization: `Bearer ${harness.tokenA}`,
        "content-type": "application/json",
      },
      payload: {
        name: "Evil Corp",
        slug: "evil",
        adminEmail: "admin@evil.example",
        adminName: "Evil Admin",
      },
    });
    expect(res.statusCode).toBe(403);
    expect(errorCode(res.json())).toBe(ErrorCode.AUTH_FORBIDDEN);
    expect(harness.store.orgs.find((org) => org.slug === "evil")).toBeUndefined();
  });

  it("does not attach an Org A invitee to Org B via body orgId", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "POST",
      url: "/api/v1/invites/accept",
      headers: { "content-type": "application/json" },
      payload: {
        token: INVITE_A_TOKEN,
        name: "New Member",
        password: "NewPassword123!",
        orgId: ORG_B,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { orgId: string; userId: string } };
    expect(body.data.orgId).toBe(ORG_A);
    expect(harness.store.members.some((row) => row.userId === body.data.userId && row.orgId === ORG_B)).toBe(
      false,
    );
    expect(harness.store.members.some((row) => row.userId === body.data.userId && row.orgId === ORG_A)).toBe(
      true,
    );
  });

  it("cannot use an Org A invite token to become a member of Org B", async () => {
    harness = await createHarness();
    await harness.app.inject({
      method: "POST",
      url: "/api/v1/invites/accept",
      headers: { "content-type": "application/json" },
      payload: {
        token: INVITE_A_TOKEN,
        name: "New Member",
        password: "NewPassword123!",
        orgId: ORG_B,
      },
    });
    const joinedB = harness.store.members.filter(
      (row) => row.email === "new-member@acme.example" && row.orgId === ORG_B,
    );
    expect(joinedB).toHaveLength(0);
  });
});

describe("support access (Section 3d)", () => {
  let harness: Awaited<ReturnType<typeof createHarness>>;

  afterEach(async () => {
    if (harness) {
      await harness.app.close();
    }
  });

  it("rejects support access without platform_super_admin even with the header, and writes no audit row", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "GET",
      url: `/api/v1/support/orgs/${ORG_B}`,
      headers: {
        authorization: `Bearer ${harness.tokenA}`,
        "x-support-access": "true",
      },
    });
    expect(res.statusCode).toBe(403);
    expect(errorCode(res.json())).toBe(ErrorCode.AUTH_FORBIDDEN);
    expect(harness.store.audits).toHaveLength(0);
  });

  it("rejects platform_super_admin support reads without X-Support-Access", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "GET",
      url: `/api/v1/support/orgs/${ORG_B}`,
      headers: { authorization: `Bearer ${harness.tokenSuper}` },
    });
    expect(res.statusCode).toBe(403);
    expect(errorCode(res.json())).toBe(ErrorCode.SUPPORT_ACCESS_REQUIRED);
    expect(harness.store.audits).toHaveLength(0);
  });

  it("allows platform_super_admin + header to read an org and writes support_access.org_viewed", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "GET",
      url: `/api/v1/support/orgs/${ORG_B}`,
      headers: {
        authorization: `Bearer ${harness.tokenSuper}`,
        "x-support-access": "true",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      success: true,
      data: { id: ORG_B, slug: "globex" },
    });
    expect(harness.store.audits).toEqual([
      {
        orgId: ORG_B,
        actorUserId: SUPER,
        action: SUPPORT_ACCESS_ACTION,
        resourceType: "organization",
        resourceId: ORG_B,
      },
    ]);
  });

  it("still rejects platform_super_admin on normal org routes (requireOrgContext unchanged)", async () => {
    harness = await createHarness();
    const res = await harness.app.inject({
      method: "GET",
      url: `/api/v1/orgs/${ORG_B}`,
      headers: {
        authorization: `Bearer ${harness.tokenSuper}`,
        "x-support-access": "true",
      },
    });
    expect(res.statusCode).toBe(403);
    expect(errorCode(res.json())).toBe(ErrorCode.ORG_ACCESS_DENIED);
    expect(harness.store.audits).toHaveLength(0);
  });
});
