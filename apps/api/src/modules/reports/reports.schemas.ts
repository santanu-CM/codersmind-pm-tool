import { z } from "zod";
import { calendarDateSchema } from "../tasks/tasks.dates.js";

export const reportsOrgParamsSchema = z.object({
  orgId: z.string().uuid(),
});

const projectFilter = { projectId: z.string().uuid().optional() };

export const reportsBaseQuerySchema = z.object(projectFilter).strict();

/** `today` is the caller's calendar date (same convention as Overview due buckets). */
export const reportsTodayQuerySchema = z
  .object({ ...projectFilter, today: calendarDateSchema })
  .strict();

/** Billing period = calendar month (UTC). Default: the server's current month. */
export const reportsTimeQuerySchema = z
  .object({
    ...projectFilter,
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must be YYYY-MM")
      .optional(),
  })
  .strict();
