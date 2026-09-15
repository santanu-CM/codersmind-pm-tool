import type { OrgRole, PrismaClient } from "@prisma/client";

export type ProjectRef = {
  id: string;
  orgId: string;
};

export type MemberRef = {
  userId: string;
  role: OrgRole;
};

export type TaskRef = {
  id: string;
  orgId: string;
  projectId: string;
};

export type CommentRecord = {
  id: string;
  orgId: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

export type CommentsRepository = {
  findProject(orgId: string, projectId: string): Promise<ProjectRef | null>;
  findProjectMember(orgId: string, projectId: string, userId: string): Promise<MemberRef | null>;
  findTask(orgId: string, projectId: string, taskId: string): Promise<TaskRef | null>;
  listComments(orgId: string, taskId: string): Promise<CommentRecord[]>;
  findComment(orgId: string, taskId: string, commentId: string): Promise<CommentRecord | null>;
  createComment(input: { orgId: string; taskId: string; authorId: string; body: string }): Promise<CommentRecord>;
  updateComment(input: {
    orgId: string;
    taskId: string;
    commentId: string;
    body: string;
  }): Promise<CommentRecord | null>;
  deleteComment(orgId: string, taskId: string, commentId: string): Promise<boolean>;
};

const commentSelect = {
  id: true,
  orgId: true,
  taskId: true,
  authorId: true,
  body: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function createPrismaCommentsRepository(prisma: PrismaClient): CommentsRepository {
  return {
    async findProject(orgId, projectId) {
      return prisma.project.findFirst({
        where: { id: projectId, orgId, deletedAt: null },
        select: { id: true, orgId: true },
      });
    },

    async findProjectMember(orgId, projectId, userId) {
      return prisma.projectMember.findFirst({
        where: { orgId, projectId, userId },
        select: { userId: true, role: true },
      });
    },

    async findTask(orgId, projectId, taskId) {
      return prisma.task.findFirst({
        where: { id: taskId, orgId, projectId, deletedAt: null },
        select: { id: true, orgId: true, projectId: true },
      });
    },

    async listComments(orgId, taskId) {
      return prisma.taskComment.findMany({
        where: { orgId, taskId },
        orderBy: { createdAt: "asc" },
        select: commentSelect,
      });
    },

    async findComment(orgId, taskId, commentId) {
      return prisma.taskComment.findFirst({
        where: { id: commentId, orgId, taskId },
        select: commentSelect,
      });
    },

    async createComment(input) {
      return prisma.taskComment.create({
        data: {
          orgId: input.orgId,
          taskId: input.taskId,
          authorId: input.authorId,
          body: input.body,
        },
        select: commentSelect,
      });
    },

    async updateComment(input) {
      const existing = await prisma.taskComment.findFirst({
        where: { id: input.commentId, orgId: input.orgId, taskId: input.taskId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      return prisma.taskComment.update({
        where: { id: input.commentId },
        data: { body: input.body },
        select: commentSelect,
      });
    },

    async deleteComment(orgId, taskId, commentId) {
      const existing = await prisma.taskComment.findFirst({
        where: { id: commentId, orgId, taskId },
        select: { id: true },
      });
      if (!existing) {
        return false;
      }
      await prisma.taskComment.delete({ where: { id: commentId } });
      return true;
    },
  };
}
