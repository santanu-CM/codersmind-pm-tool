import type { PrismaClient } from "@prisma/client";
import { parseCalendarDate } from "../tasks/tasks.dates.js";

export type ReportProjectRef = { id: string; name: string };

export type CompletionCountRow = { projectId: string; total: number; completed: number };

export type OverdueTaskRow = {
  id: string;
  projectId: string;
  number: number;
  title: string;
  dueDate: string;
  assignees: { userId: string; name: string }[];
};

export type TimeSumRow = { key: string; billable: boolean; seconds: number };

export type StageCountRow = {
  projectId: string;
  stageId: string;
  name: string;
  position: number;
  isDoneColumn: boolean;
  count: number;
};

export type TimeSumInput = {
  orgId: string;
  projectIds: string[];
  start: Date;
  end: Date;
  /** Restrict to one user's own entries (client role). */
  userId?: string;
};

/**
 * Fixed, bounded queries for the five Section 5 reports. Every method takes an
 * explicit `projectIds` set the service already resolved for visibility; no
 * method reads across an org without that set.
 */
export type ReportsRepository = {
  /** `userId` null = all org projects (admin/manager). Ordered by name, capped at `limit`. */
  listVisibleProjects: (
    orgId: string,
    userId: string | null,
    limit: number,
  ) => Promise<ReportProjectRef[]>;
  countCompletion: (
    orgId: string,
    projectIds: string[],
    windowStart: Date,
  ) => Promise<CompletionCountRow[]>;
  listOverdueTasks: (
    orgId: string,
    projectIds: string[],
    today: string,
    limit: number,
  ) => Promise<{ rows: OverdueTaskRow[]; total: number }>;
  sumTimeByProject: (input: TimeSumInput) => Promise<TimeSumRow[]>;
  sumTimeByUser: (input: TimeSumInput) => Promise<TimeSumRow[]>;
  listUserNames: (userIds: string[]) => Promise<{ id: string; name: string }[]>;
  countTasksByStage: (orgId: string, projectIds: string[]) => Promise<StageCountRow[]>;
};

function liveTaskWhere(orgId: string, projectIds: string[]) {
  return { orgId, projectId: { in: projectIds }, deletedAt: null };
}

function timeWhere(input: TimeSumInput) {
  return {
    orgId: input.orgId,
    projectId: { in: input.projectIds },
    startedAt: { gte: input.start, lt: input.end },
    // Running timers have no duration yet; they count once stopped.
    endedAt: { not: null },
    ...(input.userId ? { userId: input.userId } : {}),
  };
}

export function createPrismaReportsRepository(prisma: PrismaClient): ReportsRepository {
  return {
    async listVisibleProjects(orgId, userId, limit) {
      return prisma.project.findMany({
        where: {
          orgId,
          deletedAt: null,
          ...(userId ? { members: { some: { userId } } } : {}),
        },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: limit,
      });
    },

    async countCompletion(orgId, projectIds, windowStart) {
      if (projectIds.length === 0) return [];
      // Denominator: tasks still open plus tasks completed inside the window.
      // Tasks completed before the window are history, not "last 30 days".
      const base = liveTaskWhere(orgId, projectIds);
      const [totals, completed] = await Promise.all([
        prisma.task.groupBy({
          by: ["projectId"],
          where: { ...base, OR: [{ completedAt: null }, { completedAt: { gte: windowStart } }] },
          _count: { _all: true },
        }),
        prisma.task.groupBy({
          by: ["projectId"],
          where: { ...base, completedAt: { gte: windowStart } },
          _count: { _all: true },
        }),
      ]);
      const done = new Map(completed.map((row) => [row.projectId, row._count._all]));
      return totals.map((row) => ({
        projectId: row.projectId,
        total: row._count._all,
        completed: done.get(row.projectId) ?? 0,
      }));
    },

    async listOverdueTasks(orgId, projectIds, today, limit) {
      if (projectIds.length === 0) return { rows: [], total: 0 };
      const where = {
        ...liveTaskWhere(orgId, projectIds),
        completedAt: null,
        stage: { isDoneColumn: false },
        dueDate: { lt: parseCalendarDate(today) },
      };
      const [rows, total] = await Promise.all([
        prisma.task.findMany({
          where,
          select: {
            id: true,
            projectId: true,
            number: true,
            title: true,
            dueDate: true,
            assignees: { select: { userId: true, user: { select: { name: true } } } },
          },
          orderBy: [{ dueDate: "asc" }, { number: "asc" }],
          take: limit,
        }),
        prisma.task.count({ where }),
      ]);
      return {
        total,
        rows: rows.map((row) => ({
          id: row.id,
          projectId: row.projectId,
          number: row.number,
          title: row.title,
          dueDate: (row.dueDate as Date).toISOString().slice(0, 10),
          assignees: row.assignees.map((a) => ({ userId: a.userId, name: a.user.name })),
        })),
      };
    },

    async sumTimeByProject(input) {
      if (input.projectIds.length === 0) return [];
      const rows = await prisma.timeEntry.groupBy({
        by: ["projectId", "billable"],
        where: timeWhere(input),
        _sum: { durationSeconds: true },
      });
      return rows.map((row) => ({
        key: row.projectId,
        billable: row.billable,
        seconds: row._sum.durationSeconds ?? 0,
      }));
    },

    async sumTimeByUser(input) {
      if (input.projectIds.length === 0) return [];
      const rows = await prisma.timeEntry.groupBy({
        by: ["userId", "billable"],
        where: timeWhere(input),
        _sum: { durationSeconds: true },
      });
      return rows.map((row) => ({
        key: row.userId,
        billable: row.billable,
        seconds: row._sum.durationSeconds ?? 0,
      }));
    },

    async listUserNames(userIds) {
      if (userIds.length === 0) return [];
      return prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      });
    },

    async countTasksByStage(orgId, projectIds) {
      if (projectIds.length === 0) return [];
      const [stages, counts] = await Promise.all([
        prisma.stage.findMany({
          where: { orgId, projectId: { in: projectIds } },
          select: { id: true, projectId: true, name: true, position: true, isDoneColumn: true },
          orderBy: [{ projectId: "asc" }, { position: "asc" }],
        }),
        prisma.task.groupBy({
          by: ["stageId"],
          where: liveTaskWhere(orgId, projectIds),
          _count: { _all: true },
        }),
      ]);
      const byStage = new Map(counts.map((row) => [row.stageId, row._count._all]));
      return stages.map((stage) => ({
        projectId: stage.projectId,
        stageId: stage.id,
        name: stage.name,
        position: stage.position,
        isDoneColumn: stage.isDoneColumn,
        count: byStage.get(stage.id) ?? 0,
      }));
    },
  };
}
