import type { OrgRole, PrismaClient } from "@prisma/client";

export type ProjectRecord = {
  id: string;
  orgId: string;
  name: string;
  description: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

export type ProjectMemberRecord = {
  orgId: string;
  projectId: string;
  userId: string;
  role: OrgRole;
  email: string;
  name: string;
};

export type OrgMemberRef = {
  orgId: string;
  userId: string;
  role: OrgRole;
};

export type ProjectsRepository = {
  listProjectsByOrg: (orgId: string) => Promise<ProjectRecord[]>;
  listProjectsForUser: (orgId: string, userId: string) => Promise<ProjectRecord[]>;
  findProject: (orgId: string, projectId: string) => Promise<ProjectRecord | null>;
  createProject: (input: {
    orgId: string;
    name: string;
    description: string;
    creatorUserId: string;
    creatorRole: OrgRole;
  }) => Promise<ProjectRecord>;
  updateProject: (input: {
    orgId: string;
    projectId: string;
    name?: string;
    description?: string;
  }) => Promise<ProjectRecord | null>;
  listProjectMembers: (orgId: string, projectId: string) => Promise<ProjectMemberRecord[]>;
  findProjectMember: (
    orgId: string,
    projectId: string,
    userId: string,
  ) => Promise<{ orgId: string; projectId: string; userId: string; role: OrgRole } | null>;
  addProjectMember: (input: {
    orgId: string;
    projectId: string;
    userId: string;
    role: OrgRole;
  }) => Promise<ProjectMemberRecord>;
  removeProjectMember: (orgId: string, projectId: string, userId: string) => Promise<boolean>;
  findOrgMember: (orgId: string, userId: string) => Promise<OrgMemberRef | null>;
};

const projectSelect = {
  id: true,
  orgId: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} as const;

export function createPrismaProjectsRepository(prisma: PrismaClient): ProjectsRepository {
  return {
    async listProjectsByOrg(orgId) {
      return prisma.project.findMany({
        where: { orgId, deletedAt: null },
        select: projectSelect,
        orderBy: { name: "asc" },
      });
    },

    async listProjectsForUser(orgId, userId) {
      return prisma.project.findMany({
        where: { orgId, deletedAt: null, members: { some: { userId } } },
        select: projectSelect,
        orderBy: { name: "asc" },
      });
    },

    async findProject(orgId, projectId) {
      return prisma.project.findFirst({
        where: { id: projectId, orgId, deletedAt: null },
        select: projectSelect,
      });
    },

    async createProject(input) {
      return prisma.$transaction(async (tx) => {
        const project = await tx.project.create({
          data: {
            orgId: input.orgId,
            name: input.name,
            description: input.description,
          },
          select: projectSelect,
        });
        await tx.projectMember.create({
          data: {
            orgId: input.orgId,
            projectId: project.id,
            userId: input.creatorUserId,
            role: input.creatorRole,
          },
        });
        await tx.stage.createMany({
          data: [
            {
              orgId: input.orgId,
              projectId: project.id,
              name: "To do",
              position: 0,
            },
            {
              orgId: input.orgId,
              projectId: project.id,
              name: "In progress",
              position: 1,
            },
            {
              orgId: input.orgId,
              projectId: project.id,
              name: "Done",
              position: 2,
              isDoneColumn: true,
            },
          ],
        });
        await tx.taskList.create({
          data: {
            orgId: input.orgId,
            projectId: project.id,
            name: "General",
            position: 0,
          },
        });
        return project;
      });
    },

    async updateProject(input) {
      const existing = await prisma.project.findFirst({
        where: { id: input.projectId, orgId: input.orgId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      return prisma.project.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        select: projectSelect,
      });
    },

    async listProjectMembers(orgId, projectId) {
      const rows = await prisma.projectMember.findMany({
        where: { orgId, projectId },
        include: { user: { select: { email: true, name: true } } },
        orderBy: { createdAt: "asc" },
      });
      return rows.map((row) => ({
        orgId: row.orgId,
        projectId: row.projectId,
        userId: row.userId,
        role: row.role,
        email: row.user.email,
        name: row.user.name,
      }));
    },

    async findProjectMember(orgId, projectId, userId) {
      return prisma.projectMember.findFirst({
        where: { orgId, projectId, userId },
        select: { orgId: true, projectId: true, userId: true, role: true },
      });
    },

    async addProjectMember(input) {
      const row = await prisma.projectMember.create({
        data: {
          orgId: input.orgId,
          projectId: input.projectId,
          userId: input.userId,
          role: input.role,
        },
        include: { user: { select: { email: true, name: true } } },
      });
      return {
        orgId: row.orgId,
        projectId: row.projectId,
        userId: row.userId,
        role: row.role,
        email: row.user.email,
        name: row.user.name,
      };
    },

    async removeProjectMember(orgId, projectId, userId) {
      const result = await prisma.projectMember.deleteMany({
        where: { orgId, projectId, userId },
      });
      return result.count > 0;
    },

    async findOrgMember(orgId, userId) {
      return prisma.orgMember.findUnique({
        where: { orgId_userId: { orgId, userId } },
        select: { orgId: true, userId: true, role: true },
      });
    },
  };
}
