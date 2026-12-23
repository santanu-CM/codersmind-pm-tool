import { randomUUID } from "node:crypto";
import { PrismaClient, type OrgRole } from "@prisma/client";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashToken, systemTokenGenerator } from "../../lib/crypto.js";
import { createAuthGuards } from "../../plugins/auth-guards.js";
import { registerErrorHandler } from "../../plugins/error-handler.js";
import { registerRateLimit } from "../../plugins/rate-limit.js";
import { testDatabaseUrl } from "../../test-support/database-url.js";
import { createJwtSigner } from "../auth/auth.jwt.js";
import { createPrismaAuthRepository } from "../auth/auth.repository.js";
import type { InviteCreatedInput } from "./orgs.events.js";
import { createPrismaOrgRepository } from "./orgs.repository.js";
import { registerOrgRoutes } from "./orgs.routes.js";
import { OrgService } from "./orgs.service.js";

const HOUR = 3_600_000;

describe("resend and cancel invites (Postgres)", () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const jwt = createJwtSigner("invite-secret", "15m");
  const acme = randomUUID();
  const globex = randomUUID();
  const users: Record<string, { id: string; orgId: string; role: OrgRole }> = {
    admin: { id: randomUUID(), orgId: acme, role: "admin" },
    manager: { id: randomUUID(), orgId: acme, role: "manager" },
    member: { id: randomUUID(), orgId: acme, role: "member" },
    client: { id: randomUUID(), orgId: acme, role: "client" },
    globexAdmin: { id: randomUUID(), orgId: globex, role: "admin" },
  };
  const emailDomain = `${randomUUID()}.test`;
  let sent: InviteCreatedInput[] = [];
  let redisDown = false;
  let now = new Date();
  let app: FastifyInstance;

  const as = async (who: string, method: "GET" | "POST", url: string, payload?: object) => {
    const user = users[who];
    const token = await jwt.signAccessToken({
      sub: user.id,
      orgId: user.orgId,
      isPlatformSuperAdmin: false,
    });
    const response = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${token}` },
      ...(payload ? { payload } : {}),
    });
    const body = response.json() as {
      data: Record<string, unknown> | null;
      error: { code: string } | null;
    };
    return { status: response.statusCode, code: body.error?.code, data: body.data };
  };

  const invite = async (role: OrgRole = "member", email = `${randomUUID()}@${emailDomain}`) => {
    const created = await as("admin", "POST", `/orgs/${acme}/invites`, { email, role });
    expect(created.status).toBe(201);
    return { id: created.data!.id as string, email, token: sent.at(-1)!.inviteToken };
  };
  const resend = (who: string, id: string, orgId = acme) =>
    as(who, "POST", `/orgs/${orgId}/invites/${id}/resend`);
  const cancel = (who: string, id: string, orgId = acme) =>
    as(who, "POST", `/orgs/${orgId}/invites/${id}/cancel`);
  const accept = async (token: string) => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/invites/accept",
      payload: { token, name: "Invitee", password: "DevPassword123!" },
    });
    return {
      status: response.statusCode,
      code: (response.json() as { error: { code: string } | null }).error?.code,
    };
  };
  const row = (id: string) => prisma.invite.findUniqueOrThrow({ where: { id } });
  const audits = (id: string) =>
    prisma.auditLog.findMany({ where: { resourceType: "invite", resourceId: id } });

  beforeAll(async () => {
    for (const [name, id] of [["Acme", acme], ["Globex", globex]] as const) {
      await prisma.organization.create({ data: { id, name, slug: id } });
    }
    for (const user of Object.values(users)) {
      await prisma.user.create({
        data: { id: user.id, email: `${user.id}@${emailDomain}`, name: user.role, passwordHash: "x" },
      });
      await prisma.orgMember.create({
        data: { orgId: user.orgId, userId: user.id, role: user.role },
      });
    }
  });

  beforeEach(async () => {
    sent = [];
    redisDown = false;
    now = new Date();
    const orgRepo = createPrismaOrgRepository(prisma);
    const service = new OrgService(
      orgRepo,
      {
        async inviteCreated(input) {
          if (redisDown) {
            throw new Error("redis unavailable");
          }
          sent.push(input);
        },
      },
      { now: () => new Date(now) },
      systemTokenGenerator,
      { inviteExpiresIn: "72h", bcryptCost: 4 },
    );
    app = Fastify();
    await registerErrorHandler(app);
    await registerRateLimit(app, { jwt });
    await registerOrgRoutes(
      app,
      service,
      createAuthGuards({ jwt, authRepo: createPrismaAuthRepository(prisma), orgRepo }),
    );
  });

  afterAll(async () => {
    const orgId = { in: [acme, globex] };
    await prisma.auditLog.deleteMany({ where: { orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { email: { endsWith: emailDomain } } });
    await prisma.$disconnect();
  });

  it("resend sends a new link, restarts the 72 hours and kills the old link", async () => {
    const first = await invite();
    now = new Date(now.getTime() + 50 * HOUR);
    const result = await resend("admin", first.id);

    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({
      id: first.id,
      status: "pending",
      expiresAt: new Date(now.getTime() + 72 * HOUR).toISOString(),
    });
    expect(JSON.stringify(result.data)).not.toContain("oken");
    expect(sent).toHaveLength(2);
    const newToken = sent[1].inviteToken;
    expect(sent[1]).toMatchObject({ inviteId: first.id, orgId: acme, email: first.email });
    expect(newToken).not.toBe(first.token);

    expect(await accept(first.token)).toEqual({ status: 400, code: "INVITE_TOKEN_INVALID" });
    // Past the first link's deadline, inside the new one.
    now = new Date(now.getTime() + 60 * HOUR);
    expect((await accept(newToken)).status).toBe(200);
  });

  it("cancel revokes the invite, its link stops working, and the email can be invited again", async () => {
    const first = await invite();
    const result = await cancel("manager", first.id);
    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({ id: first.id, status: "revoked" });
    expect(await accept(first.token)).toEqual({ status: 400, code: "INVITE_REVOKED" });

    const second = await invite("member", first.email);
    expect(second.id).not.toBe(first.id);
    expect((await accept(second.token)).status).toBe(200);
    expect((await row(first.id)).status).toBe("revoked");
  });

  it("records who did it, without the token", async () => {
    const target = await invite();
    const before = await row(target.id);
    await resend("manager", target.id);
    await cancel("admin", target.id);
    const entries = await audits(target.id);
    expect(entries).toHaveLength(2);
    expect(entries.find((entry) => entry.action === "invite.resent")).toMatchObject({
      orgId: acme,
      actorUserId: users.manager.id,
      metadata: { email: target.email, previousExpiresAt: before.expiresAt.toISOString() },
    });
    expect(entries.find((entry) => entry.action === "invite.revoked")).toMatchObject({
      orgId: acme,
      actorUserId: users.admin.id,
    });
    const text = JSON.stringify(entries);
    for (const event of sent) {
      expect(text).not.toContain(event.inviteToken);
      expect(text).not.toContain(hashToken(event.inviteToken));
    }
  });

  it("another organization's admin can do neither, through either organization's path", async () => {
    const target = await invite();
    const before = await row(target.id);
    for (const act of [resend, cancel]) {
      expect(await act("globexAdmin", target.id, acme)).toMatchObject({
        status: 403,
        code: "ORG_ID_MISMATCH",
      });
      expect(await act("globexAdmin", target.id, globex)).toMatchObject({
        status: 404,
        code: "INVITE_NOT_FOUND",
      });
    }
    expect(await row(target.id)).toEqual(before);
    expect(await audits(target.id)).toHaveLength(0);
    expect(sent).toHaveLength(1);
  });

  it("members and clients get 403", async () => {
    const target = await invite();
    for (const who of ["member", "client"]) {
      for (const act of [resend, cancel]) {
        expect(await act(who, target.id)).toMatchObject({ status: 403, code: "AUTH_FORBIDDEN" });
      }
    }
    expect((await row(target.id)).status).toBe("pending");
    expect(sent).toHaveLength(1);
  });

  it("a manager cannot resend or cancel an admin's invite", async () => {
    const target = await invite("admin");
    for (const act of [resend, cancel]) {
      expect(await act("manager", target.id)).toMatchObject({
        status: 403,
        code: "INVITE_ROLE_NOT_ALLOWED",
      });
    }
    expect((await resend("admin", target.id)).status).toBe(200);
  });

  it("refuses invites that are no longer pending, and ids that do not exist", async () => {
    const revoked = await invite();
    await cancel("admin", revoked.id);
    const accepted = await invite();
    expect((await accept(accepted.token)).status).toBe(200);
    const expired = await invite();
    now = new Date(now.getTime() + 73 * HOUR);

    for (const act of [resend, cancel]) {
      expect(await act("admin", revoked.id)).toMatchObject({ status: 409, code: "INVITE_REVOKED" });
      expect(await act("admin", accepted.id)).toMatchObject({
        status: 409,
        code: "INVITE_ALREADY_ACCEPTED",
      });
      expect(await act("admin", expired.id)).toMatchObject({ status: 409, code: "INVITE_EXPIRED" });
      expect(await act("admin", randomUUID())).toMatchObject({
        status: 404,
        code: "INVITE_NOT_FOUND",
      });
      expect(await act("admin", "not-a-uuid")).toMatchObject({
        status: 400,
        code: "VALIDATION_ERROR",
      });
    }
  });

  it("keeps the old link working when the new email cannot be queued", async () => {
    const target = await invite();
    const before = await row(target.id);
    redisDown = true;
    expect((await resend("admin", target.id)).status).toBe(500);
    expect(await row(target.id)).toEqual(before);
    expect(await audits(target.id)).toHaveLength(0);
    expect((await accept(target.token)).status).toBe(200);
  });

  it("never accepts an invite that was cancelled at the same moment, and accepts a link once", async () => {
    for (let round = 0; round < 6; round += 1) {
      const target = await invite();
      const [accepted, cancelled] = await Promise.all([
        accept(target.token),
        cancel("admin", target.id),
      ]);
      expect([accepted.status, cancelled.status].filter((s) => s === 200)).toHaveLength(1);
      const joined = await prisma.orgMember.count({
        where: { orgId: acme, user: { email: target.email } },
      });
      expect(joined).toBe(accepted.status === 200 ? 1 : 0);
      expect((await row(target.id)).status).toBe(accepted.status === 200 ? "accepted" : "revoked");
    }
    const twice = await invite();
    const results = await Promise.all([accept(twice.token), accept(twice.token)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  }, 30_000);

  it("limits resend to 10 and cancel to 30 a minute per user", async () => {
    const count = async (act: typeof resend) => {
      for (let i = 0; i < 40; i += 1) {
        if ((await act("admin", randomUUID())).status === 429) {
          return i;
        }
      }
      return Infinity;
    };
    expect(await count(resend)).toBe(10);
    expect(await count(cancel)).toBe(30);
  });
});
