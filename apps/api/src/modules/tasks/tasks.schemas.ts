import { z } from "zod";
import { calendarDateSchema } from "./tasks.dates.js";

const nameSchema = z.string().trim().min(1).max(120);
const titleSchema = z.string().trim().min(1).max(200);
const descriptionSchema = z.string().max(20_000);
const colorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const prioritySchema = z.enum(["none", "low", "medium", "high", "urgent"]);

export const projectParamsSchema = z.object({
  orgId: z.string().uuid(),
  projectId: z.string().uuid(),
});

export const stageParamsSchema = projectParamsSchema.extend({
  stageId: z.string().uuid(),
});

export const taskListParamsSchema = projectParamsSchema.extend({
  taskListId: z.string().uuid(),
});

export const taskParamsSchema = projectParamsSchema.extend({
  taskId: z.string().uuid(),
});

export const labelParamsSchema = projectParamsSchema.extend({
  labelId: z.string().uuid(),
});

export const boardQuerySchema = z
  .object({
    taskListId: z.string().uuid().optional(),
  })
  .strict();

export const createStageBodySchema = z
  .object({
    name: nameSchema,
    isDoneColumn: z.boolean().optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const patchStageBodySchema = z
  .object({
    name: nameSchema.optional(),
    isDoneColumn: z.boolean().optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.isDoneColumn !== undefined, {
    message: "At least one field is required",
  });

export const reorderStagesBodySchema = z
  .object({
    orderedIds: z.array(z.string().uuid()).min(1),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const createTaskListBodySchema = z
  .object({
    name: nameSchema,
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const patchTaskListBodySchema = z
  .object({
    name: nameSchema.optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined, {
    message: "At least one field is required",
  });

export const reorderTaskListsBodySchema = z
  .object({
    orderedIds: z.array(z.string().uuid()).min(1),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const createTaskBodySchema = z
  .object({
    title: titleSchema,
    stageId: z.string().uuid(),
    taskListId: z.string().uuid(),
    description: descriptionSchema.optional(),
    parentTaskId: z.string().uuid().optional(),
    assigneeUserIds: z.array(z.string().uuid()).max(25).optional(),
    dueDate: calendarDateSchema.nullable().optional(),
    priority: prioritySchema.optional(),
    labelIds: z.array(z.string().uuid()).optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const patchTaskBodySchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    taskListId: z.string().uuid().optional(),
    assigneeUserIds: z.array(z.string().uuid()).max(25).optional(),
    dueDate: calendarDateSchema.nullable().optional(),
    startDate: calendarDateSchema.nullable().optional(),
    priority: prioritySchema.optional(),
    labelIds: z.array(z.string().uuid()).optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict()
  .refine(
    (body) =>
      body.title !== undefined ||
      body.description !== undefined ||
      body.taskListId !== undefined ||
      body.assigneeUserIds !== undefined ||
      body.dueDate !== undefined ||
      body.startDate !== undefined ||
      body.priority !== undefined ||
      body.labelIds !== undefined,
    { message: "At least one field is required" },
  );

export const moveTaskBodySchema = z
  .object({
    stageId: z.string().uuid(),
    index: z.number().int().min(0),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const createLabelBodySchema = z
  .object({
    name: nameSchema,
    color: colorSchema.optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict();
