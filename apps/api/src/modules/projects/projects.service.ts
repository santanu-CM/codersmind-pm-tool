import type { OrgRole } from "@prisma/client";
import { AppError, ErrorCode } from "../../errors.js";
import type { ProjectMemberRecord, ProjectRecord, ProjectsRepository } from "./projects.repository.js";

function canSeeAllProjects(role: OrgRole): boolean {
  return role === "admin" || role === "manager";
}

function toPublicProject(project: ProjectRecord) {
  return {
    id: project.id,
    orgId: project.orgId,
    name: project.name,
    description: project.description,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export class ProjectsService {
  constructor(private readonly repo: ProjectsRepository) {}

  async listProjects(input: { orgId: string; userId: string; role: OrgRole }) {
    const rows = canSeeAllProjects(input.role)
      ? await this.repo.listProjectsByOrg(input.orgId)
      : await this.repo.listProjectsForUser(input.orgId, input.userId);
    return rows.map(toPublicProject);
  }

  async getProject(input: { orgId: string; projectId: string; userId: string; role: OrgRole }) {
    const project = await this.requireVisibleProject(input);
    return toPublicProject(project);
  }

  async createProject(input: {
    orgId: string;
    userId: string;
    role: OrgRole;
    name: string;
    description?: string;
    bodyOrgId?: string;
  }) {
    void input.bodyOrgId;
    const project = await this.repo.createProject({
      orgId: input.orgId,
      name: input.name,
      description: input.description ?? "",
      creatorUserId: input.userId,
      creatorRole: input.role,
    });
    return toPublicProject(project);
  }

  async patchProject(input: {
    orgId: string;
    projectId: string;
    name?: string;
    description?: string;
    bodyOrgId?: string;
  }) {
    void input.bodyOrgId;
    const updated = await this.repo.updateProject({
      orgId: input.orgId,
      projectId: input.projectId,
      name: input.name,
      description: input.description,
    });
    if (!updated) {
      throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
    }
    return toPublicProject(updated);
  }

  async listMembers(input: { orgId: string; projectId: string; userId: string; role: OrgRole }) {
    await this.requireVisibleProject(input);
    return this.repo.listProjectMembers(input.orgId, input.projectId);
  }

  async addMember(input: {
    orgId: string;
    projectId: string;
    targetUserId: string;
    bodyOrgId?: string;
  }): Promise<ProjectMemberRecord> {
    void input.bodyOrgId;
    const project = await this.repo.findProject(input.orgId, input.projectId);
    if (!project) {
      throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
    }

    const orgMember = await this.repo.findOrgMember(input.orgId, input.targetUserId);
    if (!orgMember) {
      throw new AppError(ErrorCode.USER_NOT_ORG_MEMBER, "User is not a member of this organization", 403);
    }

    const existing = await this.repo.findProjectMember(input.orgId, input.projectId, input.targetUserId);
    if (existing) {
      throw new AppError(ErrorCode.PROJECT_MEMBER_EXISTS, "User is already a member of this project", 409);
    }

    return this.repo.addProjectMember({
      orgId: input.orgId,
      projectId: input.projectId,
      userId: input.targetUserId,
      role: orgMember.role,
    });
  }

  async removeMember(input: { orgId: string; projectId: string; targetUserId: string }) {
    const project = await this.repo.findProject(input.orgId, input.projectId);
    if (!project) {
      throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
    }
    const removed = await this.repo.removeProjectMember(
      input.orgId,
      input.projectId,
      input.targetUserId,
    );
    if (!removed) {
      throw new AppError(ErrorCode.PROJECT_MEMBER_NOT_FOUND, "Project member not found", 404);
    }
    return { removed: true };
  }

  private async requireVisibleProject(input: {
    orgId: string;
    projectId: string;
    userId: string;
    role: OrgRole;
  }): Promise<ProjectRecord> {
    const project = await this.repo.findProject(input.orgId, input.projectId);
    if (!project) {
      throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
    }
    if (canSeeAllProjects(input.role)) {
      return project;
    }
    const membership = await this.repo.findProjectMember(input.orgId, input.projectId, input.userId);
    if (!membership) {
      throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
    }
    return project;
  }
}
