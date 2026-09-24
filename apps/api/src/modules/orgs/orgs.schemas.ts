import { z } from "zod";

const emailSchema = z.string().trim().email().toLowerCase();
const passwordSchema = z.string().min(10).max(128);
const nameSchema = z.string().trim().min(1).max(120);
const orgRoleSchema = z.enum(["admin", "manager", "member", "client"]);

export const createPlatformOrgBodySchema = z.object({
  name: nameSchema,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase letters, numbers, and hyphens"),
  adminEmail: emailSchema,
  adminName: nameSchema,
});

export const createOrgInviteBodySchema = z
  .object({
    email: emailSchema,
    role: orgRoleSchema,
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const acceptInviteBodySchema = z
  .object({
    token: z.string().min(1),
    name: nameSchema,
    password: passwordSchema,
    orgId: z.string().uuid().optional(),
  })
  .strict();

export const setMemberDisabledBodySchema = z
  .object({
    disabled: z.boolean(),
  })
  .strict();

export type CreatePlatformOrgBody = z.infer<typeof createPlatformOrgBodySchema>;
export type CreateOrgInviteBody = z.infer<typeof createOrgInviteBodySchema>;
export type AcceptInviteBody = z.infer<typeof acceptInviteBodySchema>;
export type SetMemberDisabledBody = z.infer<typeof setMemberDisabledBodySchema>;
