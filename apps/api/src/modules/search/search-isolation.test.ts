import { existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { PrismaClient, type OrgRole } from "@prisma/client";
import { ErrorCode } from "../../errors.js";
import { createJwtSigner } from "../auth/auth.jwt.js";
import { createPrismaAuthRepository } from "../auth/auth.repository.js";
import { createPrismaOrgRepository } from "../orgs/orgs.repository.js";
import { createAuthGuards } from "../../plugins/auth-guards.js";
import { registerErrorHandler } from "../../plugins/error-handler.js";
import { createPrismaSearchRepository } from "./search.repository.js";
import { registerSearchRoutes } from "./search.routes.js";
import { SearchService } from "./search.service.js";

/**
 * Real-Postgres isolation suite for GET /api/v1/search: visibility lives in
 * SQL here (tsvector / pg_trgm), so an in-memory fake could not prove it.
 * Needs DATABASE_URL (env or apps/api/.env) with migrations applied.
 */
function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = fileURLToPath(new URL("../../../.env", import.meta.url));
  if (!existsSync(envPath)) {
    throw new Error(`DATABASE_URL is required for search isolation tests (${envPath} missing)`);
  }
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    const eq = trimmed.indexOf("=");
    if (!trimmed.startsWith("#") && eq !== -1 && trimmed.slice(0, eq) === "DATABASE_URL") {
      process.env.DATABASE_URL = trimmed.slice(eq + 1);
      return process.env.DATABASE_URL;
    }
  }
  throw new Error("DATABASE_URL is missing from apps/api/.env");
}

// Unique letters-only tag so rows from other runs / seeds never match.
const TAG = `zq${randomBytes(4).toString("hex").replace(/\d/g, (d) => "abcdefghij"[Number(d)]!)}`;
const NUM_BASE = 900_000 + Math.floor(Math.random() * 90_000);

type Ids = {
  orgA: string;
  orgB: string;
  users: Record<"adminA" | "memberA" | "clientA" | "disabledA" | "adminB", string>;
  p1: string;
  p2: string;
  pDeleted: string;
  pB: string;
};

describe("GET /api/v1/search — tenant + project isolation (Postgres)", () => {
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let ids: Ids;
  const tokens: Record<string, string> = {};

  async function seedProject(orgId: string, name: string, deleted = false) {
    const project = await prisma.project.create({
      data: { orgId, name, deletedAt: deleted ? new Date() : null },
    });
    const stage = await prisma.stage.create({
      data: { orgId, projectId: project.id, name: "To do", position: 0 },
    });
    const list = await prisma.taskList.create({
      data: { orgId, projectId: project.id, name: "General", position: 0 },
    });
    return { id: project.id, stageId: stage.id, taskListId: list.id };
  }

  async function seedTask(
    orgId: string,
    project: { id: string; stageId: string; taskListId: string },
    number: number,
    title: string,
    extra: { description?: string; deleted?: boolean } = {},
  ) {
    await prisma.task.create({
      data: {
        orgId,
        projectId: project.id,
        stageId: project.stageId,
        taskListId: project.taskListId,
        number,
        title,
        description: extra.description ?? "",
        position: number,
        deletedAt: extra.deleted ? new Date() : null,
      },
    });
  }

  async function seedUser(name: string, orgId: string, role: OrgRole, disabled = false) {
    const user = await prisma.user.create({
      data: { name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@${TAG}.test` },
    });
    await prisma.orgMember.create({
      data: { orgId, userId: user.id, role, disabledAt: disabled ? new Date() : null },
    });
    return user.id;
  }

  beforeAll(async () => {
    loadDatabaseUrl();
    prisma = new PrismaClient();

    const orgA = await prisma.organization.create({ data: { name: `A ${TAG}`, slug: `a-${TAG}` } });
    const orgB = await prisma.organization.create({ data: { name: `B ${TAG}`, slug: `b-${TAG}` } });
    const users = {
      adminA: await seedUser(`${TAG} Admin Alpha`, orgA.id, "admin"),
      memberA: await seedUser(`${TAG} Member Alpha`, orgA.id, "member"),
      clientA: await seedUser(`${TAG} Client Alpha`, orgA.id, "client"),
      disabledA: await seedUser(`${TAG} Disabled Alpha`, orgA.id, "member", true),
      adminB: await seedUser(`${TAG} Admin Bravo`, orgB.id, "admin"),
    };

    const p1 = await seedProject(orgA.id, `${TAG} Shared Project`);
    const p2 = await seedProject(orgA.id, `${TAG} Internal Project`);
    const pDeleted = await seedProject(orgA.id, `${TAG} Deleted Project`, true);
    const pB = await seedProject(orgB.id, `${TAG} Foreign Project`);

    for (const userId of [users.memberA, users.clientA]) {
      await prisma.projectMember.create({
        data: { orgId: orgA.id, projectId: p1.id, userId, role: "member" },
      });
    }
    await prisma.projectMember.create({
      data: { orgId: orgA.id, projectId: p2.id, userId: users.adminA, role: "admin" },
    });

    await seedTask(orgA.id, p1, NUM_BASE + 1, `${TAG} launch checklist`, {
      description: "<p>Final <strong>rollout</strong> steps</p>",
    });
    await seedTask(orgA.id, p2, NUM_BASE + 2, `${TAG} internal roadmap`);
    await seedTask(orgA.id, p1, NUM_BASE + 3, `${TAG} removed task`, { deleted: true });
    await seedTask(orgA.id, pDeleted, NUM_BASE + 4, `${TAG} task in deleted project`);
    await seedTask(orgB.id, pB, NUM_BASE + 5, `${TAG} foreign task`);

    ids = { orgA: orgA.id, orgB: orgB.id, users, p1: p1.id, p2: p2.id, pDeleted: pDeleted.id, pB: pB.id };

    const jwt = createJwtSigner("search-isolation-secret", "15m");
    app = Fastify();
    await registerErrorHandler(app);
    const guards = createAuthGuards({
      jwt,
      authRepo: createPrismaAuthRepository(prisma),
      orgRepo: createPrismaOrgRepository(prisma),
    });
    await registerSearchRoutes(app, new SearchService(createPrismaSearchRepository(prisma)), guards);
    await app.ready();
    for (const [key, userId] of Object.entries(users)) {
      tokens[key] = await jwt.signAccessToken({ sub: userId, orgId: null, isPlatformSuperAdmin: false });
    }
  });

  afterAll(async () => {
    await app?.close();
    if (prisma && ids) {
      await prisma.organization.deleteMany({ where: { id: { in: [ids.orgA, ids.orgB] } } });
      await prisma.user.deleteMany({ where: { id: { in: Object.values(ids.users) } } });
    }
    await prisma?.$disconnect();
  });

  async function search(user: keyof Ids["users"], orgId: string, query: Record<string, string>) {
    const qs = new URLSearchParams(query).toString();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/search?${qs}`,
      headers: { authorization: `Bearer ${tokens[user]}`, "x-org-id": orgId },
    });
    return { status: response.statusCode, body: response.json() };
  }

  const titles = (body: { data: { groups: { tasks?: { items: { title: string }[] } } } }) =>
    (body.data.groups.tasks?.items ?? []).map((item) => item.title).sort();
  const projectNames = (body: { data: { groups: { projects?: { items: { name: string }[] } } } }) =>
    (body.data.groups.projects?.items ?? []).map((item) => item.name).sort();
  const peopleNames = (body: { data: { groups: { people?: { items: { name: string }[] } } } }) =>
    (body.data.groups.people?.items ?? []).map((item) => item.name).sort();

  it("admin sees every live project and task of their own org only", async () => {
    const { status, body } = await search("adminA", ids.orgA, { q: TAG });
    expect(status).toBe(200);
    expect(titles(body)).toEqual([`${TAG} internal roadmap`, `${TAG} launch checklist`]);
    expect(projectNames(body)).toEqual([`${TAG} Internal Project`, `${TAG} Shared Project`]);
    expect(peopleNames(body)).toEqual([
      `${TAG} Admin Alpha`,
      `${TAG} Client Alpha`,
      `${TAG} Member Alpha`,
    ]);
    expect(JSON.stringify(body)).not.toContain("Foreign");
    expect(JSON.stringify(body)).not.toContain("Bravo");
    expect(JSON.stringify(body)).not.toContain("Deleted");
    expect(JSON.stringify(body)).not.toContain("removed");
  });

  it.each(["memberA", "clientA"] as const)("%s only sees projects they belong to", async (user) => {
    const { status, body } = await search(user, ids.orgA, { q: TAG });
    expect(status).toBe(200);
    expect(titles(body)).toEqual([`${TAG} launch checklist`]);
    expect(projectNames(body)).toEqual([`${TAG} Shared Project`]);
    expect(JSON.stringify(body)).not.toContain("Internal");
  });

  it("task-number fast path respects visibility", async () => {
    const hidden = await search("memberA", ids.orgA, { q: `#${NUM_BASE + 2}` });
    expect(hidden.status).toBe(200);
    expect(titles(hidden.body)).toEqual([]);

    const visible = await search("adminA", ids.orgA, { q: `#${NUM_BASE + 2}` });
    expect(visible.body.data.groups.tasks.items[0]).toMatchObject({
      number: NUM_BASE + 2,
      title: `${TAG} internal roadmap`,
      projectId: ids.p2,
    });

    const foreign = await search("adminA", ids.orgA, { q: `#${NUM_BASE + 5}` });
    expect(titles(foreign.body)).toEqual([]);
  });

  it("another org's id in X-Org-Id is rejected", async () => {
    const { status, body } = await search("adminA", ids.orgB, { q: TAG });
    expect(status).toBe(403);
    expect(body.error.code).toBe(ErrorCode.ORG_ACCESS_DENIED);
  });

  it("scope=project on an invisible or foreign project is PROJECT_NOT_FOUND", async () => {
    const notMember = await search("clientA", ids.orgA, { q: TAG, scope: "project", project_id: ids.p2 });
    expect(notMember.status).toBe(404);
    expect(notMember.body.error.code).toBe(ErrorCode.PROJECT_NOT_FOUND);

    const foreign = await search("adminA", ids.orgA, { q: TAG, scope: "project", project_id: ids.pB });
    expect(foreign.status).toBe(404);

    const deleted = await search("adminA", ids.orgA, { q: TAG, scope: "project", project_id: ids.pDeleted });
    expect(deleted.status).toBe(404);
  });

  it("scope=project narrows tasks, projects and people to that project", async () => {
    const { status, body } = await search("memberA", ids.orgA, {
      q: TAG,
      scope: "project",
      project_id: ids.p1,
    });
    expect(status).toBe(200);
    expect(titles(body)).toEqual([`${TAG} launch checklist`]);
    expect(projectNames(body)).toEqual([`${TAG} Shared Project`]);
    expect(peopleNames(body)).toEqual([`${TAG} Client Alpha`, `${TAG} Member Alpha`]);
  });

  it("matches description words, prefixes and typos; HTML tags are not indexed", async () => {
    const description = await search("adminA", ids.orgA, { q: "rollout", type: "tasks" });
    expect(titles(description.body)).toContain(`${TAG} launch checklist`);

    const prefix = await search("adminA", ids.orgA, { q: `${TAG} chec`, type: "tasks" });
    // The fuzzy branch may also admit titles sharing the tag; the prefix hit ranks first.
    expect(prefix.body.data.groups.tasks.items[0].title).toBe(`${TAG} launch checklist`);

    const typo = await search("adminA", ids.orgA, { q: `${TAG} checklst`, type: "tasks" });
    expect(typo.body.data.groups.tasks.items[0].title).toBe(`${TAG} launch checklist`);

    const tag = await search("adminA", ids.orgA, { q: "strong", type: "tasks" });
    expect(titles(tag.body)).not.toContain(`${TAG} launch checklist`);
  });

  it("type=… returns one paginated group with hasMore", async () => {
    const first = await search("adminA", ids.orgA, { q: TAG, type: "people", limit: "2" });
    expect(Object.keys(first.body.data.groups)).toEqual(["people"]);
    expect(first.body.data.groups.people.items).toHaveLength(2);
    expect(first.body.data.groups.people.page).toEqual({ limit: 2, offset: 0, hasMore: true });

    const second = await search("adminA", ids.orgA, { q: TAG, type: "people", limit: "2", offset: "2" });
    expect(second.body.data.groups.people.items).toHaveLength(1);
    expect(second.body.data.groups.people.page.hasMore).toBe(false);
  });

  it("odd input is a 200 or a validation error, never a 500", async () => {
    for (const q of ["a & | ! :* ( )", "'; drop table tasks; --", "100%_\\", "<p>"]) {
      const { status } = await search("adminA", ids.orgA, { q });
      expect(status).toBe(200);
    }
    expect((await search("adminA", ids.orgA, { q: "a" })).status).toBe(400);
    expect((await search("adminA", ids.orgA, { q: TAG, scope: "project" })).status).toBe(400);
  });
});
