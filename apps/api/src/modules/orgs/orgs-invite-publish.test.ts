import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ErrorCode } from "../../errors.js";
import { hashToken, systemClock, systemTokenGenerator } from "../../lib/crypto.js";
import { testDatabaseUrl } from "../../test-support/database-url.js";
import type { InviteCreatedInput, OrgEventPublisher } from "./orgs.events.js";
import { createPrismaOrgRepository } from "./orgs.repository.js";
import { OrgService } from "./orgs.service.js";

describe("invites when the event cannot be published (Postgres)", () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const orgId = randomUUID();
  const adminId = randomUUID();
  const newOrgSlug = `new-${randomUUID()}`;
  const published: InviteCreatedInput[] = [];
  let redisDown = false;
  const events: OrgEventPublisher = {
    async inviteCreated(input) {
      if (redisDown) {
        throw new Error("redis unavailable");
      }
      published.push(input);
    },
  };
  const service = new OrgService(
    createPrismaOrgRepository(prisma),
    events,
    systemClock,
    systemTokenGenerator,
    { inviteExpiresIn: "7d", bcryptCost: 4 },
  );

  beforeAll(async () => {
    await prisma.user.create({
      data: { id: adminId, email: `${adminId}@invite.test`, name: "Admin", passwordHash: "x" },
    });
    await prisma.organization.create({ data: { id: orgId, name: "Invite Org", slug: orgId } });
    await prisma.orgMember.create({ data: { orgId, userId: adminId, role: "admin" } });
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { OR: [{ id: orgId }, { slug: newOrgSlug }] } });
    await prisma.user.deleteMany({ where: { id: adminId } });
    await prisma.$disconnect();
  });

  it("leaves no pending invite behind, so the same email can be invited again", async () => {
    const email = `${randomUUID()}@invitee.test`;
    const invite = () =>
      service.inviteUser({ actorUserId: adminId, actorRole: "admin", orgId, email, role: "member" });

    redisDown = true;
    await expect(invite()).rejects.toThrow("redis unavailable");
    expect(await prisma.invite.count({ where: { orgId, email } })).toBe(0);

    redisDown = false;
    const sent = await invite();
    const row = await prisma.invite.findUniqueOrThrow({ where: { id: sent.id } });
    expect(published.at(-1)).toMatchObject({ inviteId: sent.id, orgId, email });
    // The emailed token must be the one the stored invite accepts.
    expect(hashToken(published.at(-1)!.inviteToken)).toBe(row.tokenHash);
    await expect(invite()).rejects.toMatchObject({ code: ErrorCode.INVITE_ALREADY_PENDING });
  });

  it("does not leave a half-created organization holding the slug", async () => {
    const create = () =>
      service.createOrgWithFirstAdmin({
        actorUserId: adminId,
        name: "New Org",
        slug: newOrgSlug,
        adminEmail: `${randomUUID()}@invitee.test`,
        adminName: "First Admin",
      });

    redisDown = true;
    await expect(create()).rejects.toThrow("redis unavailable");
    expect(await prisma.organization.count({ where: { slug: newOrgSlug } })).toBe(0);

    redisDown = false;
    const created = await create();
    expect(created.organization.slug).toBe(newOrgSlug);
  });
});
