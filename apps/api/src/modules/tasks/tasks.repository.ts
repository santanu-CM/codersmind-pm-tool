import type { OrgRole, Prisma, PrismaClient, TaskPriority } from "@prisma/client";
import { Prisma as PrismaNS } from "@prisma/client";
import { compactMove } from "./tasks.order.js";

export type ProjectRef = {
  id: string;
  orgId: string;
};

export type MemberRef = {
  userId: string;
  role: OrgRole;
};

export type TaskListRecord = {
  id: string;
  orgId: string;
  projectId: string;
  name: string;
  position: number;
  isDoneColumn: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type LabelRecord = {
  id: string;
  orgId: string;
  projectId: string;
  name: string;
  color: string;
};

export type TaskRecord = {
  id: string;
  orgId: string;
  projectId: string;
  taskListId: string;
  parentTaskId: string | null;
  number: number;
  title: string;
  description: string;
  priority: TaskPriority;
  position: number;
  assigneeUserId: string | null;
  createdByUserId: string | null;
  dueDate: Date | null;
  startDate: Date | null;
  endDate: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  labels: LabelRecord[];
};

export type CreateTaskInput = {
  orgId: string;
  projectId: string;
  taskListId: string;
  parentTaskId: string | null;
  title: string;
  description: string;
  priority: TaskPriority;
  assigneeUserId: string | null;
  createdByUserId: string;
  dueDate: Date | null;
  labelIds: string[];
  completedAt: Date | null;
};

export type UpdateTaskInput = {
  orgId: string;
  projectId: string;
  taskId: string;
  title?: string;
  description?: string;
  assigneeUserId?: string | null;
  dueDate?: Date | null;
  priority?: TaskPriority;
  labelIds?: string[];
};

export type MoveTaskInput = {
  orgId: string;
  projectId: string;
  taskId: string;
  destListId: string;
  index: number;
  now: Date;
};

export type TasksRepository = {
  findProject: (orgId: string, projectId: string) => Promise<ProjectRef | null>;
  findProjectMember: (orgId: string, projectId: string, userId: string) => Promise<MemberRef | null>;
  findOrgMember: (orgId: string, userId: string) => Promise<MemberRef | null>;
  findUserEmail: (userId: string) => Promise<string | null>;

  listTaskLists: (orgId: string, projectId: string) => Promise<TaskListRecord[]>;
  findTaskList: (orgId: string, projectId: string, taskListId: string) => Promise<TaskListRecord | null>;
  createTaskList: (input: {
    orgId: string;
    projectId: string;
    name: string;
    isDoneColumn: boolean;
  }) => Promise<TaskListRecord>;
  updateTaskList: (input: {
    orgId: string;
    projectId: string;
    taskListId: string;
    name?: string;
    isDoneColumn?: boolean;
  }) => Promise<TaskListRecord | null>;
  countTaskLists: (orgId: string, projectId: string) => Promise<number>;
  countLiveTasksInList: (orgId: string, projectId: string, taskListId: string) => Promise<number>;
  deleteTaskList: (orgId: string, projectId: string, taskListId: string) => Promise<boolean>;
  reorderTaskLists: (orgId: string, projectId: string, orderedIds: string[]) => Promise<TaskListRecord[]>;

  listTasks: (orgId: string, projectId: string) => Promise<TaskRecord[]>;
  findTask: (orgId: string, projectId: string, taskId: string) => Promise<TaskRecord | null>;
  createTask: (input: CreateTaskInput) => Promise<TaskRecord>;
  updateTask: (input: UpdateTaskInput) => Promise<TaskRecord | null>;
  softDeleteTask: (orgId: string, projectId: string, taskId: string, deletedAt: Date) => Promise<TaskRecord | null>;
  moveTask: (input: MoveTaskInput) => Promise<TaskRecord | null>;

  listLabels: (orgId: string, projectId: string) => Promise<LabelRecord[]>;
  createLabel: (input: {
    orgId: string;
    projectId: string;
    name: string;
    color: string;
  }) => Promise<LabelRecord>;
  findLabelsByIds: (orgId: string, projectId: string, ids: string[]) => Promise<LabelRecord[]>;
};

const listSelect = {
  id: true,
  orgId: true,
  projectId: true,
  name: true,
  position: true,
  isDoneColumn: true,
  createdAt: true,
  updatedAt: true,
} as const;

const labelSelect = {
  id: true,
  orgId: true,
  projectId: true,
  name: true,
  color: true,
} as const;

const taskInclude = {
  labels: { include: { label: { select: labelSelect } } },
} as const;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

function toTaskRecord(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    projectId: row.projectId,
    taskListId: row.taskListId,
    parentTaskId: row.parentTaskId,
    number: row.number,
    title: row.title,
    description: row.description,
    priority: row.priority,
    position: row.position,
    assigneeUserId: row.assigneeUserId,
    createdByUserId: row.createdByUserId,
    dueDate: row.dueDate,
    startDate: row.startDate,
    endDate: row.endDate,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    labels: row.labels.map((link) => link.label),
  };
}

export function isTaskNestingDbError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const blob = `${error.message} ${error instanceof PrismaNS.PrismaClientKnownRequestError ? JSON.stringify(error.meta) : ""}`;
  return blob.includes("TASK_NESTING_NOT_ALLOWED");
}

export function createPrismaTasksRepository(prisma: PrismaClient): TasksRepository {
  return {
    async findProject(orgId, projectId) {
      return prisma.project.findFirst({
        where: { id: projectId, orgId, deletedAt: null },
        select: { id: true, orgId: true },
      });
    },

    async findProjectMember(orgId, projectId, userId) {
      const row = await prisma.projectMember.findFirst({
        where: { orgId, projectId, userId },
        select: { userId: true, role: true },
      });
      return row;
    },

    async findOrgMember(orgId, userId) {
      const row = await prisma.orgMember.findUnique({
        where: { orgId_userId: { orgId, userId } },
        select: { userId: true, role: true },
      });
      return row;
    },

    async findUserEmail(userId) {
      const row = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      return row?.email ?? null;
    },

    async listTaskLists(orgId, projectId) {
      return prisma.taskList.findMany({
        where: { orgId, projectId },
        select: listSelect,
        orderBy: [{ position: "asc" }, { id: "asc" }],
      });
    },

    async findTaskList(orgId, projectId, taskListId) {
      return prisma.taskList.findFirst({
        where: { id: taskListId, orgId, projectId },
        select: listSelect,
      });
    },

    async createTaskList(input) {
      const max = await prisma.taskList.aggregate({
        where: { orgId: input.orgId, projectId: input.projectId },
        _max: { position: true },
      });
      return prisma.taskList.create({
        data: {
          orgId: input.orgId,
          projectId: input.projectId,
          name: input.name,
          isDoneColumn: input.isDoneColumn,
          position: (max._max.position ?? -1) + 1,
        },
        select: listSelect,
      });
    },

    async updateTaskList(input) {
      const existing = await prisma.taskList.findFirst({
        where: { id: input.taskListId, orgId: input.orgId, projectId: input.projectId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      return prisma.taskList.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isDoneColumn !== undefined ? { isDoneColumn: input.isDoneColumn } : {}),
        },
        select: listSelect,
      });
    },

    async countTaskLists(orgId, projectId) {
      return prisma.taskList.count({ where: { orgId, projectId } });
    },

    async countLiveTasksInList(orgId, projectId, taskListId) {
      return prisma.task.count({
        where: { orgId, projectId, taskListId, deletedAt: null },
      });
    },

    async deleteTaskList(orgId, projectId, taskListId) {
      const result = await prisma.taskList.deleteMany({
        where: { id: taskListId, orgId, projectId },
      });
      return result.count > 0;
    },

    async reorderTaskLists(orgId, projectId, orderedIds) {
      return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM task_lists
          WHERE org_id = ${orgId}::uuid AND project_id = ${projectId}::uuid
          FOR UPDATE
        `;
        await Promise.all(
          orderedIds.map((id, position) =>
            tx.taskList.updateMany({
              where: { id, orgId, projectId },
              data: { position },
            }),
          ),
        );
        return tx.taskList.findMany({
          where: { orgId, projectId },
          select: listSelect,
          orderBy: [{ position: "asc" }, { id: "asc" }],
        });
      });
    },

    async listTasks(orgId, projectId) {
      const rows = await prisma.task.findMany({
        where: { orgId, projectId, deletedAt: null },
        include: taskInclude,
        orderBy: [{ position: "asc" }, { id: "asc" }],
      });
      return rows.map(toTaskRecord);
    },

    async findTask(orgId, projectId, taskId) {
      const row = await prisma.task.findFirst({
        where: { id: taskId, orgId, projectId, deletedAt: null },
        include: taskInclude,
      });
      return row ? toTaskRecord(row) : null;
    },

    async createTask(input) {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.orgId}))`;
        const maxNumber = await tx.task.aggregate({
          where: { orgId: input.orgId },
          _max: { number: true },
        });
        const maxPosition = await tx.task.aggregate({
          where: {
            orgId: input.orgId,
            projectId: input.projectId,
            taskListId: input.taskListId,
            deletedAt: null,
          },
          _max: { position: true },
        });
        const row = await tx.task.create({
          data: {
            orgId: input.orgId,
            projectId: input.projectId,
            taskListId: input.taskListId,
            parentTaskId: input.parentTaskId,
            number: (maxNumber._max.number ?? 0) + 1,
            title: input.title,
            description: input.description,
            priority: input.priority,
            position: (maxPosition._max.position ?? -1) + 1,
            assigneeUserId: input.assigneeUserId,
            createdByUserId: input.createdByUserId,
            dueDate: input.dueDate,
            completedAt: input.completedAt,
            labels: {
              create: input.labelIds.map((labelId) => ({
                orgId: input.orgId,
                labelId,
              })),
            },
          },
          include: taskInclude,
        });
        return toTaskRecord(row);
      });
    },

    async updateTask(input) {
      const existing = await prisma.task.findFirst({
        where: { id: input.taskId, orgId: input.orgId, projectId: input.projectId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      return prisma.$transaction(async (tx) => {
        if (input.labelIds) {
          await tx.taskLabel.deleteMany({ where: { orgId: input.orgId, taskId: existing.id } });
          if (input.labelIds.length > 0) {
            await tx.taskLabel.createMany({
              data: input.labelIds.map((labelId) => ({
                orgId: input.orgId,
                taskId: existing.id,
                labelId,
              })),
            });
          }
        }
        const row = await tx.task.update({
          where: { id: existing.id },
          data: {
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.assigneeUserId !== undefined ? { assigneeUserId: input.assigneeUserId } : {}),
            ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
            ...(input.priority !== undefined ? { priority: input.priority } : {}),
          },
          include: taskInclude,
        });
        return toTaskRecord(row);
      });
    },

    async softDeleteTask(orgId, projectId, taskId, deletedAt) {
      const existing = await prisma.task.findFirst({
        where: { id: taskId, orgId, projectId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      const row = await prisma.task.update({
        where: { id: existing.id },
        data: { deletedAt },
        include: taskInclude,
      });
      return toTaskRecord(row);
    },

    async moveTask(input) {
      return prisma.$transaction(async (tx) => {
        const task = await tx.task.findFirst({
          where: {
            id: input.taskId,
            orgId: input.orgId,
            projectId: input.projectId,
            deletedAt: null,
          },
        });
        if (!task) {
          return null;
        }
        const dest = await tx.taskList.findFirst({
          where: { id: input.destListId, orgId: input.orgId, projectId: input.projectId },
        });
        if (!dest) {
          return null;
        }

        const listIds = task.taskListId === dest.id ? [dest.id] : [task.taskListId, dest.id];
        for (const listId of listIds) {
          await tx.$queryRaw`
            SELECT id FROM tasks
            WHERE org_id = ${input.orgId}::uuid
              AND task_list_id = ${listId}::uuid
              AND deleted_at IS NULL
            ORDER BY position ASC, id ASC
            FOR UPDATE
          `;
        }

        const destRows = await tx.task.findMany({
          where: {
            orgId: input.orgId,
            projectId: input.projectId,
            taskListId: dest.id,
            deletedAt: null,
          },
          select: { id: true },
          orderBy: [{ position: "asc" }, { id: "asc" }],
        });
        const destIds = compactMove(
          destRows.map((row) => row.id),
          task.id,
          input.index,
        );

        if (task.taskListId !== dest.id) {
          const sourceRows = await tx.task.findMany({
            where: {
              orgId: input.orgId,
              projectId: input.projectId,
              taskListId: task.taskListId,
              deletedAt: null,
              id: { not: task.id },
            },
            select: { id: true },
            orderBy: [{ position: "asc" }, { id: "asc" }],
          });
          await Promise.all(
            sourceRows.map((row, position) =>
              tx.task.update({ where: { id: row.id }, data: { position } }),
            ),
          );
        }

        await Promise.all(
          destIds.map((id, position) =>
            tx.task.update({
              where: { id },
              data: {
                position,
                taskListId: dest.id,
                ...(id === task.id
                  ? {
                      completedAt: dest.isDoneColumn
                        ? task.taskListId === dest.id
                          ? (task.completedAt ?? input.now)
                          : input.now
                        : null,
                    }
                  : {}),
              },
            }),
          ),
        );

        const row = await tx.task.findFirst({
          where: { id: task.id },
          include: taskInclude,
        });
        return row ? toTaskRecord(row) : null;
      });
    },

    async listLabels(orgId, projectId) {
      return prisma.label.findMany({
        where: { orgId, projectId },
        select: labelSelect,
        orderBy: { name: "asc" },
      });
    },

    async createLabel(input) {
      return prisma.label.create({
        data: input,
        select: labelSelect,
      });
    },

    async findLabelsByIds(orgId, projectId, ids) {
      if (ids.length === 0) {
        return [];
      }
      return prisma.label.findMany({
        where: { orgId, projectId, id: { in: ids } },
        select: labelSelect,
      });
    },
  };
}
