import type { OrgRole } from "@prisma/client";
import { AppError, ErrorCode } from "../../errors.js";
import type { SearchRepository, SearchVisibility } from "./search.repository.js";
import {
  parseSearchTerm,
  SEARCH_PREVIEW_LIMIT,
  SEARCH_TYPES,
  type SearchQuery,
  type SearchType,
} from "./search.schemas.js";

type Page = { limit: number; offset: number; hasMore: boolean };

export type SearchResult = {
  q: string;
  scope: "org" | "project";
  projectId: string | null;
  groups: {
    tasks?: {
      items: {
        id: string;
        number: number;
        title: string;
        projectId: string;
        projectName: string;
        parentTaskId: string | null;
        completed: boolean;
      }[];
      page: Page;
    };
    projects?: { items: { id: string; name: string }[]; page: Page };
    people?: { items: { id: string; name: string; email: string; role: OrgRole }[]; page: Page };
  };
};

function seesAllProjects(role: OrgRole): boolean {
  return role === "admin" || role === "manager";
}

export class SearchService {
  constructor(private readonly repo: SearchRepository) {}

  async search(
    actor: { orgId: string; userId: string; role: OrgRole },
    query: SearchQuery,
  ): Promise<SearchResult> {
    const projectId = query.scope === "project" ? (query.project_id ?? null) : null;
    const visibility: SearchVisibility = {
      orgId: actor.orgId,
      userId: actor.userId,
      seesAllProjects: seesAllProjects(actor.role),
      projectId,
    };
    if (projectId && !(await this.repo.isProjectVisible(visibility, projectId))) {
      throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
    }

    const term = parseSearchTerm(query.q);
    const limit = query.limit ?? SEARCH_PREVIEW_LIMIT;
    // Offset only applies to a single-type ("see all") list.
    const offset = query.type ? query.offset : 0;
    // One extra row reports hasMore without a COUNT(*).
    const fetchPage = { limit: limit + 1, offset };
    const pageOf = (rows: unknown[]): Page => ({ limit, offset, hasMore: rows.length > limit });
    const types: readonly SearchType[] = query.type ? [query.type] : SEARCH_TYPES;

    const groups: SearchResult["groups"] = {};
    await Promise.all(
      types.map(async (type) => {
        if (type === "tasks") {
          const rows = await this.repo.searchTasks(visibility, term, fetchPage);
          groups.tasks = {
            items: rows.slice(0, limit).map((row) => ({
              id: row.id,
              number: row.number,
              title: row.title,
              projectId: row.projectId,
              projectName: row.projectName,
              parentTaskId: row.parentTaskId,
              completed: row.completedAt !== null,
            })),
            page: pageOf(rows),
          };
        } else if (type === "projects") {
          const rows = await this.repo.searchProjects(visibility, term, fetchPage);
          groups.projects = { items: rows.slice(0, limit), page: pageOf(rows) };
        } else {
          const rows = await this.repo.searchPeople(visibility, term, fetchPage);
          groups.people = { items: rows.slice(0, limit), page: pageOf(rows) };
        }
      }),
    );

    return { q: term.text, scope: query.scope, projectId, groups };
  }
}
