import { describe, expect, it } from "vitest";
import type { OrgRole } from "@prisma/client";
import { ErrorCode } from "../../errors.js";
import type {
  OrgMemberRef,
  ProjectMemberRecord,
  ProjectRecord,
  ProjectsRepository,
} from "./projects.repository.js";
import { ProjectsService } from "./projects.service.js";

const ORG = "00000000-0000-4000-8000-000000000011";
const OTHER_ORG = "00000000-0000-4000-8000-000000000012";
const ADMIN = "00000000-0000-4000-8000-000000000002";
const MEMBER = "00000000-0000-4000-8000-000000000003";
const OUTSIDER = "00000000-0000-4000-8000-000000000004";
const PROJECT_OPEN = "00000000-0000-4000-8000-000000000021";
const PROJECT_HIDDEN = "00000000-0000-4000-8000-000000000023";
const NOW = new Date("2026-09-14T12:00:00.000Z");

class FakeRepo implements ProjectsRepository {
  projects: ProjectRecord[] = [];
  projectMembers: ProjectMemberRecord[] = [];
  orgMembers: OrgMemberRef[] = [];
  seq = 0;

  async listProjectsByOrg(orgId: string) {
    return this.projects.filter((row) => row.orgId === orgId && !row.deletedAt);
  }

  async listProjectsForUser(orgId: string, userId: string) {
    const ids = new Set(
      this.projectMembers.filter((row) => row.orgId === orgId && row.userId === userId).map((row) => row.projectId),
    );
    return this.projects.filter((row) => row.orgId === orgId && !row.deletedAt && ids.has(row.id));
  }

  async findProject(orgId: string, projectId: string) {
    return (
      this.projects.find((row) => row.id === projectId && row.orgId === orgId && !row.deletedAt) ?? null
    );
  }

  async createProject(input: {
    orgId: string;
    name: string;
    description: string;
    creatorUserId: string;
    creatorRole: OrgRole;
  }) {
    this.seq += 1;
    const project: ProjectRecord = {
      id: `proj-${this.seq}`,
      orgId: input.orgId,
      name: input.name,
      description: input.description,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    };
    this.projects.push(project);
    this.projectMembers.push({
      orgId: input.orgId,
      projectId: project.id,
      userId: input.creatorUserId,
      role: input.creatorRole,
      email: "creator@example.com",
      name: "Creator",
    });
    return project;
  }

  async updateProject(input: { orgId: string; projectId: string; name?: string; description?: string }) {
    const project = await this.findProject(input.orgId, input.projectId);
    if (!project) {
      return null;
    }
    if (input.name !== undefined) {
      project.name = input.name;
    }
    if (input.description !== undefined) {
      project.description = input.description;
    }
    project.updatedAt = NOW;
    return project;
  }

  async listProjectMembers(orgId: string, projectId: string) {
    return this.projectMembers.filter((row) => row.orgId === orgId && row.projectId === projectId);
  }

  async findProjectMember(orgId: string, projectId: string, userId: string) {
    return (
      this.projectMembers.find(
        (row) => row.orgId === orgId && row.projectId === projectId && row.userId === userId,
      ) ?? null
    );
  }

  async addProjectMember(input: { orgId: string; projectId: string; userId: string; role: OrgRole }) {
    const row: ProjectMemberRecord = {
      ...input,
      email: "added@example.com",
      name: "Added",
    };
    this.projectMembers.push(row);
    return row;
  }

  async removeProjectMember(orgId: string, projectId: string, userId: string) {
    const index = this.projectMembers.findIndex(
      (row) => row.orgId === orgId && row.projectId === projectId && row.userId === userId,
    );
    if (index === -1) {
      return false;
    }
    this.projectMembers.splice(index, 1);
    return true;
  }

  async findOrgMember(orgId: string, userId: string) {
    return this.orgMembers.find((row) => row.orgId === orgId && row.userId === userId) ?? null;
  }
}

function project(id: string, orgId = ORG): ProjectRecord {
  return {
    id,
    orgId,
    name: id,
    description: "",
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };
}

describe("ProjectsService", () => {
  it("lets admin list every org project and member list only memberships", async () => {
    const repo = new FakeRepo();
    repo.projects.push(project(PROJECT_OPEN), project(PROJECT_HIDDEN));
    repo.projectMembers.push({
      orgId: ORG,
      projectId: PROJECT_OPEN,
      userId: MEMBER,
      role: "member",
      email: "m@example.com",
      name: "Member",
    });
    const service = new ProjectsService(repo);

    const asAdmin = await service.listProjects({ orgId: ORG, userId: ADMIN, role: "admin" });
    expect(asAdmin.map((row) => row.id).sort()).toEqual([PROJECT_HIDDEN, PROJECT_OPEN].sort());

    const asManager = await service.listProjects({ orgId: ORG, userId: ADMIN, role: "manager" });
    expect(asManager.map((row) => row.id).sort()).toEqual([PROJECT_HIDDEN, PROJECT_OPEN].sort());

    const asMember = await service.listProjects({ orgId: ORG, userId: MEMBER, role: "member" });
    expect(asMember.map((row) => row.id)).toEqual([PROJECT_OPEN]);
  });

  it("hides unassigned projects from members as PROJECT_NOT_FOUND", async () => {
    const repo = new FakeRepo();
    repo.projects.push(project(PROJECT_HIDDEN));
    const service = new ProjectsService(repo);
    await expect(
      service.getProject({ orgId: ORG, projectId: PROJECT_HIDDEN, userId: MEMBER, role: "member" }),
    ).rejects.toMatchObject({ code: ErrorCode.PROJECT_NOT_FOUND, statusCode: 404 });
  });

  it("does not return another org's project when orgId is scoped", async () => {
    const repo = new FakeRepo();
    repo.projects.push(project(PROJECT_OPEN, OTHER_ORG));
    const service = new ProjectsService(repo);
    await expect(
      service.getProject({ orgId: ORG, projectId: PROJECT_OPEN, userId: ADMIN, role: "admin" }),
    ).rejects.toMatchObject({ code: ErrorCode.PROJECT_NOT_FOUND });
  });

  it("creates a project and records the creator as a member", async () => {
    const repo = new FakeRepo();
    const service = new ProjectsService(repo);
    const created = await service.createProject({
      orgId: ORG,
      userId: ADMIN,
      role: "admin",
      name: "Alpha",
      description: "First",
      bodyOrgId: OTHER_ORG,
    });
    expect(created.name).toBe("Alpha");
    expect(repo.projectMembers).toHaveLength(1);
    expect(repo.projectMembers[0].userId).toBe(ADMIN);
    expect(repo.projectMembers[0].role).toBe("admin");
  });

  it("copies the target's current org role when adding a project member", async () => {
    const repo = new FakeRepo();
    repo.projects.push(project(PROJECT_OPEN));
    repo.orgMembers.push({ orgId: ORG, userId: MEMBER, role: "member" });
    const service = new ProjectsService(repo);
    const added = await service.addMember({
      orgId: ORG,
      projectId: PROJECT_OPEN,
      targetUserId: MEMBER,
      bodyOrgId: OTHER_ORG,
    });
    expect(added.role).toBe("member");
  });

  it("rejects adding a user who is not an org member", async () => {
    const repo = new FakeRepo();
    repo.projects.push(project(PROJECT_OPEN));
    repo.orgMembers.push({ orgId: OTHER_ORG, userId: OUTSIDER, role: "admin" });
    const service = new ProjectsService(repo);
    await expect(
      service.addMember({ orgId: ORG, projectId: PROJECT_OPEN, targetUserId: OUTSIDER }),
    ).rejects.toMatchObject({ code: ErrorCode.USER_NOT_ORG_MEMBER, statusCode: 403 });
  });

  it("rejects a duplicate project member", async () => {
    const repo = new FakeRepo();
    repo.projects.push(project(PROJECT_OPEN));
    repo.orgMembers.push({ orgId: ORG, userId: MEMBER, role: "member" });
    repo.projectMembers.push({
      orgId: ORG,
      projectId: PROJECT_OPEN,
      userId: MEMBER,
      role: "member",
      email: "m@example.com",
      name: "Member",
    });
    const service = new ProjectsService(repo);
    await expect(
      service.addMember({ orgId: ORG, projectId: PROJECT_OPEN, targetUserId: MEMBER }),
    ).rejects.toMatchObject({ code: ErrorCode.PROJECT_MEMBER_EXISTS, statusCode: 409 });
  });
});
