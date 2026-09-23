import type { NotificationType, PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";

export type NotificationPayload = {
  taskId: string;
  projectId: string;
  title: string;
  projectName: string;
  kind?: "due_tomorrow" | "due_today" | "overdue";
  dueDate?: string;
};

export type NotificationRecord = {
  id: string;
  orgId: string;
  userId: string;
  type: NotificationType;
  payload: NotificationPayload;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateNotificationInput = {
  orgId: string;
  userId: string;
  type: NotificationType;
  payload: NotificationPayload;
};

export type NotificationsRepository = {
  create: (input: CreateNotificationInput) => Promise<NotificationRecord>;
  listForUser: (orgId: string, userId: string, limit: number) => Promise<NotificationRecord[]>;
  countUnread: (orgId: string, userId: string) => Promise<number>;
  markRead: (orgId: string, userId: string, id: string, readAt: Date) => Promise<NotificationRecord | null>;
  markAllRead: (orgId: string, userId: string, readAt: Date) => Promise<number>;
};

function asPayload(raw: Prisma.JsonValue): NotificationPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { taskId: "", projectId: "", title: "", projectName: "" };
  }
  const obj = raw as Record<string, unknown>;
  return {
    taskId: typeof obj.taskId === "string" ? obj.taskId : "",
    projectId: typeof obj.projectId === "string" ? obj.projectId : "",
    title: typeof obj.title === "string" ? obj.title : "",
    projectName: typeof obj.projectName === "string" ? obj.projectName : "",
    ...(typeof obj.kind === "string" ? { kind: obj.kind as NotificationPayload["kind"] } : {}),
    ...(typeof obj.dueDate === "string" ? { dueDate: obj.dueDate } : {}),
  };
}

function mapRow(row: {
  id: string;
  orgId: string;
  userId: string;
  type: NotificationType;
  payload: Prisma.JsonValue;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): NotificationRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    userId: row.userId,
    type: row.type,
    payload: asPayload(row.payload),
    readAt: row.readAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createPrismaNotificationsRepository(prisma: PrismaClient): NotificationsRepository {
  return {
    async create(input) {
      const row = await prisma.notification.create({
        data: {
          orgId: input.orgId,
          userId: input.userId,
          type: input.type,
          payload: input.payload as Prisma.InputJsonValue,
        },
      });
      return mapRow(row);
    },

    async listForUser(orgId, userId, limit) {
      const rows = await prisma.notification.findMany({
        where: { orgId, userId },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return rows.map(mapRow);
    },

    async countUnread(orgId, userId) {
      return prisma.notification.count({
        where: { orgId, userId, readAt: null },
      });
    },

    async markRead(orgId, userId, id, readAt) {
      const existing = await prisma.notification.findFirst({
        where: { id, orgId, userId },
      });
      if (!existing) {
        return null;
      }
      if (existing.readAt) {
        return mapRow(existing);
      }
      const row = await prisma.notification.update({
        where: { id },
        data: { readAt },
      });
      return mapRow(row);
    },

    async markAllRead(orgId, userId, readAt) {
      const result = await prisma.notification.updateMany({
        where: { orgId, userId, readAt: null },
        data: { readAt },
      });
      return result.count;
    },
  };
}
