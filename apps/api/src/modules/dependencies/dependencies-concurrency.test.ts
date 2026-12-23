import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ErrorCode } from "../../errors.js";
import { systemClock } from "../../lib/crypto.js";
import { testDatabaseUrl } from "../../test-support/database-url.js";
import { createPrismaDependenciesRepository } from "./dependencies.repository.js";
import { DependenciesService } from "./dependencies.service.js";

describe("dependency cycles under concurrent requests (Postgres)", () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const service = new DependenciesService(createPrismaDependenciesRepository(prisma), systemClock);
  const orgId = randomUUID();
  const userId = randomUUID();
  const projectId = randomUUID();
  const actor = { orgId, projectId, userId, role: "admin" as const };
  const taskIds: string[] = [];

  beforeAll(async () => {
    await prisma.organization.create({ data: { id: orgId, name: "Deps", slug: `deps-${orgId}` } });
    await prisma.user.create({
      data: { id: userId, email: `${userId}@deps.test`, name: "Deps", passwordHash: "x" },
    });
    await prisma.project.create({ data: { id: projectId, orgId, name: "Deps" } });
    const stage = await prisma.stage.create({ data: { orgId, projectId, name: "To do", position: 0 } });
    const list = await prisma.taskList.create({ data: { orgId, projectId, name: "List", position: 0 } });
    for (let i = 0; i < 3; i += 1) {
      const task = await prisma.task.create({
        data: {
          orgId,
          projectId,
          stageId: stage.id,
          taskListId: list.id,
          number: i + 1,
          title: `T${i}`,
          position: i,
        },
      });
      taskIds.push(task.id);
    }
  });

  beforeEach(async () => {
    await prisma.taskDependency.deleteMany({ where: { orgId } });
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { orgId } });
    await prisma.taskDependency.deleteMany({ where: { orgId } });
    await prisma.task.deleteMany({ where: { orgId } });
    await prisma.taskList.deleteMany({ where: { orgId } });
    await prisma.stage.deleteMany({ where: { orgId } });
    await prisma.project.deleteMany({ where: { orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("saves only one of two opposite links sent at the same time", async () => {
    const [a, b] = taskIds;
    for (let round = 0; round < 10; round += 1) {
      await prisma.taskDependency.deleteMany({ where: { orgId } });
      const results = await Promise.allSettled([
        service.createDependency(actor, { predecessorId: a, successorId: b }),
        service.createDependency(actor, { predecessorId: b, successorId: a }),
      ]);
      expect(await prisma.taskDependency.count({ where: { orgId } })).toBe(1);
      const rejected = results.filter((r) => r.status === "rejected");
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toMatchObject({
        code: ErrorCode.DEPENDENCY_CYCLE,
        statusCode: 409,
      });
    }
  });

  it("never closes a three-task loop", async () => {
    const [a, b, c] = taskIds;
    for (let round = 0; round < 10; round += 1) {
      await prisma.taskDependency.deleteMany({ where: { orgId } });
      await Promise.allSettled([
        service.createDependency(actor, { predecessorId: a, successorId: b }),
        service.createDependency(actor, { predecessorId: b, successorId: c }),
        service.createDependency(actor, { predecessorId: c, successorId: a }),
      ]);
      expect(await prisma.taskDependency.count({ where: { orgId } })).toBe(2);
    }
  });
});
