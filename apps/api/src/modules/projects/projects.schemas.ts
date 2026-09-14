import { z } from "zod";

const nameSchema = z.string().trim().min(1).max(120);
const descriptionSchema = z.string().max(4000);

export const createProjectBodySchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema.optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const patchProjectBodySchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    orgId: z.string().uuid().optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.description !== undefined, {
    message: "At least one field is required",
  });

export const addProjectMemberBodySchema = z
  .object({
    userId: z.string().uuid(),
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const projectIdParamsSchema = z.object({
  orgId: z.string().uuid(),
  projectId: z.string().uuid(),
});

export const projectMemberParamsSchema = z.object({
  orgId: z.string().uuid(),
  projectId: z.string().uuid(),
  userId: z.string().uuid(),
});

export type CreateProjectBody = z.infer<typeof createProjectBodySchema>;
export type PatchProjectBody = z.infer<typeof patchProjectBodySchema>;
export type AddProjectMemberBody = z.infer<typeof addProjectMemberBodySchema>;
