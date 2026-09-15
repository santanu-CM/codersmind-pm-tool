import { z } from "zod";

const commentBodySchema = z.string().trim().min(1).max(10_000);

export const projectParamsSchema = z.object({
  orgId: z.string().uuid(),
  projectId: z.string().uuid(),
});

export const taskParamsSchema = projectParamsSchema.extend({
  taskId: z.string().uuid(),
});

export const commentParamsSchema = taskParamsSchema.extend({
  commentId: z.string().uuid(),
});

export const createCommentBodySchema = z
  .object({
    body: commentBodySchema,
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const patchCommentBodySchema = z
  .object({
    body: commentBodySchema,
    orgId: z.string().uuid().optional(),
  })
  .strict();
