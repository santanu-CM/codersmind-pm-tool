import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { systemClock } from "../../lib/crypto.js";
import { testDatabaseUrl } from "../../test-support/database-url.js";
import { noopTaskEventPublisher } from "./tasks.events.js";
import { createPrismaTasksRepository } from "./tasks.repository.js";
import { TasksService } from "./tasks.service.js";

describe("changing the Done column updates its tasks (Postgres)", () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const service = new TasksService(
    createPrismaTasksRepository(prisma),
    noopTaskEventPublisher,
    systemClock,
  );
  const userId = randomUUID();
  const orgIds: string[] = [];
  let userCreated = false;

  /** One org + project with columns "Work" and "Done" (done) and one list. */
  async function seedProject() {
    if (!userCreated) {
      await prisma.user.create({
        data: { id: userId, email: `${userId}@done.test`, name: "Done", passwordHash: "x" },
      });
      userCreated = true;
    }
    const orgId = randomUUID();
    orgIds.push(orgId);
    await prisma.organization.create({ data: { id: orgId, name: "Done", slug: `done-${orgId}` } });
    const project = await prisma.project.create({ data: { orgId, name: "P" } });
    const scope = { orgId, projectId: project.id };
    const work = await prisma.stage.create({ data: { ...scope, name: "Work", position: 0 } });
    const done = await prisma.stage.create({
      data: { ...scope, name: "Done", position: 1, isDoneColumn: true },
    });
    const list = await prisma.taskList.create({ data: { ...scope, name: "L", position: 0 } });
    return {
      actor: { ...scope, userId, role: "admin" as const },
      work: work.id,
      done: done.id,
      list: list.id,
    };
  }

  let p: Awaited<ReturnType<typeof seedProject>>;
  const add = (stageId: string, title = "T") =>
    service.createTask(p.actor, { title, stageId, taskListId: p.list });
  const completedAt = async (id: string) =>
    (await prisma.task.findUniqueOrThrow({ where: { id } })).completedAt;
  const history = (taskId: string) =>
    prisma.auditLog.findMany({
      where: { taskId, action: "task.updated" },
      orderBy: { createdAt: "asc" },
    });

  beforeEach(async () => {
    p = await seedProject();
  });

  afterAll(async () => {
    const where = { orgId: { in: orgIds } };
    await prisma.auditLog.deleteMany({ where });
    await prisma.task.deleteMany({ where });
    await prisma.taskList.deleteMany({ where });
    await prisma.stage.deleteMany({ where });
    await prisma.project.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("completes the column's tasks when it is marked Done, and reopens the old column's", async () => {
    const working = await add(p.work);
    const finished = await add(p.done);
    const finishedAt = await completedAt(finished.id);
    expect(finishedAt).not.toBeNull();

    await service.patchStage(p.actor, p.work, { isDoneColumn: true });

    expect(await completedAt(working.id)).not.toBeNull();
    expect(await completedAt(finished.id)).toBeNull();

    // Evidence: who, which column, and the completion date that was cleared.
    expect(await history(working.id)).toMatchObject([
      {
        orgId: p.actor.orgId,
        actorUserId: userId,
        resourceId: working.id,
        metadata: {
          stageId: p.work,
          stageName: "Work",
          changes: [{ field: "completedAt", from: null, to: expect.any(String) }],
        },
      },
    ]);
    expect(await history(finished.id)).toMatchObject([
      {
        metadata: {
          stageId: p.done,
          stageName: "Done",
          changes: [{ field: "completedAt", from: finishedAt!.toISOString(), to: null }],
        },
      },
    ]);
  });

  it("reopens tasks when the mark is removed", async () => {
    const task = await add(p.done);
    await service.patchStage(p.actor, p.done, { isDoneColumn: false });
    expect(await completedAt(task.id)).toBeNull();
  });

  it("reopens the old column's tasks when a new column is created as Done", async () => {
    const task = await add(p.done);
    await service.createStage(p.actor, { name: "Shipped", isDoneColumn: true });
    expect(await completedAt(task.id)).toBeNull();
    expect(await history(task.id)).toHaveLength(1);
  });

  it("leaves tasks and history alone when only the name changes", async () => {
    const task = await add(p.done);
    const before = await completedAt(task.id);
    await service.patchStage(p.actor, p.done, { name: "Finished", isDoneColumn: true });
    expect(await completedAt(task.id)).toEqual(before);
    expect(await history(task.id)).toHaveLength(0);
  });

  it("touches neither deleted tasks nor other projects and organizations", async () => {
    const deleted = await add(p.work);
    await service.deleteTask(p.actor, deleted.id);
    const first = p;
    p = await seedProject();
    const foreignWork = await add(p.work);
    const foreignDone = await add(p.done);

    await service.patchStage(first.actor, first.work, { isDoneColumn: true });

    expect(await completedAt(deleted.id)).toBeNull();
    expect(await completedAt(foreignWork.id)).toBeNull();
    expect(await completedAt(foreignDone.id)).not.toBeNull();
  });

  it("agrees with the column when tasks are added or moved in at the same moment", async () => {
    for (let round = 0; round < 8; round += 1) {
      const moving = await add(p.work, `m${round}`);
      const target = await service.createStage(p.actor, { name: `Target ${round}` });
      const [, , created] = await Promise.all([
        service.patchStage(p.actor, target.id, { isDoneColumn: true }),
        service.moveTask(p.actor, moving.id, { stageId: target.id, placement: { place: "end" } }),
        add(target.id, `c${round}`),
      ]);
      expect(await completedAt(moving.id)).not.toBeNull();
      expect(await completedAt(created.id)).not.toBeNull();
    }
  }, 30_000);
});
