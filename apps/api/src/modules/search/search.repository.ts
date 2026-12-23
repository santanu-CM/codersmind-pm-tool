import { Prisma, type OrgRole, type PrismaClient } from "@prisma/client";
import type { ParsedSearchTerm } from "./search.schemas.js";

export type SearchVisibility = {
  orgId: string;
  userId: string;
  /** admin/manager see every org project; member/client only their memberships. */
  seesAllProjects: boolean;
  /** Restrict to one project (scope=project). */
  projectId: string | null;
};

export type SearchPage = { limit: number; offset: number };

export type TaskHit = {
  id: string;
  number: number;
  title: string;
  projectId: string;
  projectName: string;
  parentTaskId: string | null;
  completedAt: Date | null;
};
export type ProjectHit = { id: string; name: string };
export type PersonHit = { id: string; name: string; email: string; role: OrgRole };

export interface SearchRepository {
  isProjectVisible(visibility: SearchVisibility, projectId: string): Promise<boolean>;
  searchTasks(visibility: SearchVisibility, term: ParsedSearchTerm, page: SearchPage): Promise<TaskHit[]>;
  searchProjects(
    visibility: SearchVisibility,
    term: ParsedSearchTerm,
    page: SearchPage,
  ): Promise<ProjectHit[]>;
  searchPeople(visibility: SearchVisibility, term: ParsedSearchTerm, page: SearchPage): Promise<PersonHit[]>;
}

/**
 * Projects the caller may see. Same rule as ProjectsService / TasksService:
 * org match, not deleted, and (admin|manager or a project_members row).
 */
function visibleProjects(v: SearchVisibility): Prisma.Sql {
  const scope = v.projectId ? Prisma.sql`AND p.id = ${v.projectId}::uuid` : Prisma.empty;
  const membership = v.seesAllProjects
    ? Prisma.empty
    : Prisma.sql`AND EXISTS (
        SELECT 1 FROM project_members pm
        WHERE pm.org_id = ${v.orgId}::uuid
          AND pm.project_id = p.id
          AND pm.user_id = ${v.userId}::uuid)`;
  return Prisma.sql`
    SELECT p.id, p.name, p.updated_at, p.search_vector
    FROM projects p
    WHERE p.org_id = ${v.orgId}::uuid
      AND p.deleted_at IS NULL
      ${scope}
      ${membership}`;
}

function tsq(term: ParsedSearchTerm): Prisma.Sql {
  return term.tsquery === null
    ? Prisma.sql`NULL::tsquery`
    : Prisma.sql`to_tsquery('simple', ${term.tsquery})`;
}

type TaskRow = {
  id: string;
  number: number;
  title: string;
  project_id: string;
  project_name: string;
  parent_task_id: string | null;
  completed_at: Date | null;
};

export function buildTaskSearchSql(v: SearchVisibility, term: ParsedSearchTerm, page: SearchPage): Prisma.Sql {
  const num = term.taskNumber;
  const numberMatch = num !== null ? Prisma.sql`OR t.number = ${num}` : Prisma.empty;
  const numberFirst = num !== null ? Prisma.sql`(t.number = ${num}) DESC,` : Prisma.empty;
  // tsquery is inlined (not a CTE) so the planner can use the GIN indexes.
  return Prisma.sql`
    WITH vp AS (${visibleProjects(v)})
    SELECT t.id, t.number, t.title, t.project_id, vp.name AS project_name,
           t.parent_task_id, t.completed_at
    FROM tasks t
    JOIN vp ON vp.id = t.project_id
    WHERE t.org_id = ${v.orgId}::uuid
      AND t.deleted_at IS NULL
      AND (
        t.search_vector @@ ${tsq(term)}
        OR t.title ILIKE ${term.like}
        OR ${term.text} <% t.title
        ${numberMatch}
      )
    ORDER BY ${numberFirst}
      coalesce(ts_rank(t.search_vector, ${tsq(term)}), 0) + word_similarity(${term.text}, t.title) DESC,
      t.updated_at DESC, t.id
    LIMIT ${page.limit} OFFSET ${page.offset}`;
}

export function buildProjectSearchSql(v: SearchVisibility, term: ParsedSearchTerm, page: SearchPage): Prisma.Sql {
  return Prisma.sql`
    SELECT vp.id, vp.name
    FROM (${visibleProjects(v)}) vp
    WHERE vp.search_vector @@ ${tsq(term)}
       OR vp.name ILIKE ${term.like}
       OR ${term.text} <% vp.name
    ORDER BY coalesce(ts_rank(vp.search_vector, ${tsq(term)}), 0) + word_similarity(${term.text}, vp.name) DESC,
             vp.updated_at DESC, vp.id
    LIMIT ${page.limit} OFFSET ${page.offset}`;
}

export function buildPeopleSearchSql(v: SearchVisibility, term: ParsedSearchTerm, page: SearchPage): Prisma.Sql {
  const projectFilter = v.projectId
    ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM project_members pm
        WHERE pm.org_id = ${v.orgId}::uuid
          AND pm.project_id = ${v.projectId}::uuid
          AND pm.user_id = u.id)`
    : Prisma.empty;
  return Prisma.sql`
    SELECT u.id, u.name, u.email, om.role
    FROM org_members om
    JOIN users u ON u.id = om.user_id
    WHERE om.org_id = ${v.orgId}::uuid
      AND om.disabled_at IS NULL
      AND u.deleted_at IS NULL
      ${projectFilter}
      AND (
        u.search_vector @@ ${tsq(term)}
        OR u.name ILIKE ${term.like}
        OR u.email ILIKE ${term.like}
        OR ${term.text} <% u.name
      )
    ORDER BY coalesce(ts_rank(u.search_vector, ${tsq(term)}), 0) + word_similarity(${term.text}, u.name) DESC,
             u.name, u.id
    LIMIT ${page.limit} OFFSET ${page.offset}`;
}

export function createPrismaSearchRepository(prisma: PrismaClient): SearchRepository {
  return {
    async isProjectVisible(visibility, projectId) {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT vp.id FROM (${visibleProjects({ ...visibility, projectId })}) vp`;
      return rows.length > 0;
    },

    async searchTasks(visibility, term, page) {
      const rows = await prisma.$queryRaw<TaskRow[]>(buildTaskSearchSql(visibility, term, page));
      return rows.map((row) => ({
        id: row.id,
        number: row.number,
        title: row.title,
        projectId: row.project_id,
        projectName: row.project_name,
        parentTaskId: row.parent_task_id,
        completedAt: row.completed_at,
      }));
    },

    async searchProjects(visibility, term, page) {
      return prisma.$queryRaw<ProjectHit[]>(buildProjectSearchSql(visibility, term, page));
    },

    async searchPeople(visibility, term, page) {
      return prisma.$queryRaw<PersonHit[]>(buildPeopleSearchSql(visibility, term, page));
    },
  };
}
