import { z } from "zod";

export const SEARCH_TYPES = ["tasks", "projects", "people"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const SEARCH_PREVIEW_LIMIT = 5;
export const SEARCH_MAX_LIMIT = 50;

/** `#123` or `123` — task numbers are unique per org. */
const TASK_NUMBER_RE = /^#?(\d{1,9})$/;

export const searchQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(100),
    scope: z.enum(["org", "project"]).default("org"),
    project_id: z.string().uuid().optional(),
    type: z.enum(SEARCH_TYPES).optional(),
    limit: z.coerce.number().int().min(1).max(SEARCH_MAX_LIMIT).optional(),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .superRefine((value, ctx) => {
    if (value.scope === "project" && !value.project_id) {
      ctx.addIssue({
        code: "custom",
        path: ["project_id"],
        message: "project_id is required for scope=project",
      });
    }
    if (value.q.length < 2 && !TASK_NUMBER_RE.test(value.q)) {
      ctx.addIssue({ code: "custom", path: ["q"], message: "q must be at least 2 characters" });
    }
  });

export type SearchQuery = z.infer<typeof searchQuerySchema>;

export type ParsedSearchTerm = {
  /** Trimmed raw query, used for ILIKE / trigram similarity. */
  text: string;
  /** Escaped `%text%` pattern for ILIKE. */
  like: string;
  /** Safe prefix tsquery (`tok:* & tok:*`) or null when there are no word tokens. */
  tsquery: string | null;
  /** Task number when the query is `#123` / `123`. */
  taskNumber: number | null;
};

const MAX_TOKENS = 8;

/**
 * Builds the tsquery from letters/digits only, so raw user input never
 * reaches `to_tsquery` (whose syntax errors would otherwise surface as 500s).
 */
export function parseSearchTerm(raw: string): ParsedSearchTerm {
  const text = raw.trim();
  const numberMatch = TASK_NUMBER_RE.exec(text);
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 0)
    .slice(0, MAX_TOKENS);
  return {
    text,
    like: `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`,
    tsquery: tokens.length > 0 ? tokens.map((token) => `${token}:*`).join(" & ") : null,
    taskNumber: numberMatch ? Number(numberMatch[1]) : null,
  };
}
