import type { OrgRole } from "@prisma/client";
import { AppError, ErrorCode } from "../../errors.js";
import { systemClock, type Clock } from "../../lib/crypto.js";
import type { ProjectsRepository } from "../projects/projects.repository.js";
import type { ReportProjectRef, ReportsRepository, TimeSumRow } from "./reports.repository.js";

/** Org-wide reports cover at most this many visible projects (name order). */
export const REPORT_PROJECT_CAP = 200;
/** Overdue list returns at most this many tasks (oldest due date first). */
export const OVERDUE_TASK_CAP = 500;
export const COMPLETION_WINDOW_DAYS = 30;

type Caller = { orgId: string; userId: string; role: OrgRole; projectId?: string };

type ProjectScope = {
  projects: ReportProjectRef[];
  truncated: boolean;
};

type ProjectLookup = Pick<ProjectsRepository, "findProject" | "findProjectMember">;

function seesAllProjects(role: OrgRole): boolean {
  return role === "admin" || role === "manager";
}

function monthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number);
  return {
    start: new Date(Date.UTC(y, m - 1, 1)),
    end: new Date(Date.UTC(y, m, 1)),
  };
}

function foldTime(rows: TimeSumRow[]) {
  const out = new Map<string, { billableSeconds: number; nonBillableSeconds: number }>();
  for (const row of rows) {
    const bucket = out.get(row.key) ?? { billableSeconds: 0, nonBillableSeconds: 0 };
    if (row.billable) bucket.billableSeconds += row.seconds;
    else bucket.nonBillableSeconds += row.seconds;
    out.set(row.key, bucket);
  }
  return out;
}

export class ReportsService {
  constructor(
    private readonly repo: ReportsRepository,
    private readonly projects: ProjectLookup,
    private readonly clock: Clock = systemClock,
  ) {}

  /** 1. Task completion rate per project (completed vs total, last 30 days). */
  async completionRate(caller: Caller) {
    const scope = await this.resolveScope(caller);
    const now = this.clock.now();
    const windowStart = new Date(now.getTime() - COMPLETION_WINDOW_DAYS * 86_400_000);
    const counts = await this.repo.countCompletion(caller.orgId, ids(scope), windowStart);
    const byProject = new Map(counts.map((row) => [row.projectId, row]));
    return {
      windowDays: COMPLETION_WINDOW_DAYS,
      windowStart: windowStart.toISOString(),
      truncated: scope.truncated,
      projects: scope.projects.map((project) => {
        const row = byProject.get(project.id);
        const total = row?.total ?? 0;
        const completed = row?.completed ?? 0;
        return {
          projectId: project.id,
          projectName: project.name,
          total,
          completed,
          rate: total === 0 ? null : completed / total,
        };
      }),
    };
  }

  /** 2. Overdue tasks, grouped by assignee (a multi-assignee task appears in each group). */
  async overdueTasks(caller: Caller & { today: string }) {
    const scope = await this.resolveScope(caller);
    const { rows, total } = await this.repo.listOverdueTasks(
      caller.orgId,
      ids(scope),
      caller.today,
      OVERDUE_TASK_CAP,
    );
    const names = new Map(scope.projects.map((p) => [p.id, p.name]));
    const groups = new Map<string, { userId: string | null; name: string | null; tasks: unknown[] }>();
    for (const row of rows) {
      const task = {
        taskId: row.id,
        projectId: row.projectId,
        projectName: names.get(row.projectId) ?? "",
        number: row.number,
        title: row.title,
        dueDate: row.dueDate,
      };
      const owners = row.assignees.length > 0 ? row.assignees : [{ userId: null, name: null }];
      for (const owner of owners) {
        const key = owner.userId ?? "";
        const group = groups.get(key) ?? { userId: owner.userId, name: owner.name, tasks: [] };
        group.tasks.push(task);
        groups.set(key, group);
      }
    }
    const sorted = [...groups.values()].sort((a, b) => {
      if (a.userId === null) return 1;
      if (b.userId === null) return -1;
      return (a.name ?? "").localeCompare(b.name ?? "");
    });
    return {
      today: caller.today,
      total,
      returned: rows.length,
      truncated: scope.truncated || total > rows.length,
      groups: sorted,
    };
  }

  /** 3. Time logged per project (sum of time_entries, current billing period). */
  async timeByProject(caller: Caller & { month?: string }) {
    const scope = await this.resolveScope(caller);
    const month = caller.month ?? this.currentMonth();
    const range = monthRange(month);
    const rows = await this.repo.sumTimeByProject({
      orgId: caller.orgId,
      projectIds: ids(scope),
      ...range,
      userId: this.ownTimeOnly(caller),
    });
    const totals = foldTime(rows);
    return {
      period: { month, start: range.start.toISOString(), end: range.end.toISOString() },
      ownEntriesOnly: Boolean(this.ownTimeOnly(caller)),
      truncated: scope.truncated,
      projects: scope.projects
        .map((project) => {
          const t = totals.get(project.id) ?? { billableSeconds: 0, nonBillableSeconds: 0 };
          return {
            projectId: project.id,
            projectName: project.name,
            ...t,
            totalSeconds: t.billableSeconds + t.nonBillableSeconds,
          };
        })
        .sort((a, b) => b.totalSeconds - a.totalSeconds || a.projectName.localeCompare(b.projectName)),
    };
  }

  /** 4. Time logged per user (sum of time_entries, current billing period). */
  async timeByUser(caller: Caller & { month?: string }) {
    const scope = await this.resolveScope(caller);
    const month = caller.month ?? this.currentMonth();
    const range = monthRange(month);
    const rows = await this.repo.sumTimeByUser({
      orgId: caller.orgId,
      projectIds: ids(scope),
      ...range,
      userId: this.ownTimeOnly(caller),
    });
    const totals = foldTime(rows);
    const users = await this.repo.listUserNames([...totals.keys()]);
    const names = new Map(users.map((u) => [u.id, u.name]));
    return {
      period: { month, start: range.start.toISOString(), end: range.end.toISOString() },
      ownEntriesOnly: Boolean(this.ownTimeOnly(caller)),
      truncated: scope.truncated,
      users: [...totals.entries()]
        .map(([userId, t]) => ({
          userId,
          name: names.get(userId) ?? "",
          ...t,
          totalSeconds: t.billableSeconds + t.nonBillableSeconds,
        }))
        .sort((a, b) => b.totalSeconds - a.totalSeconds || a.name.localeCompare(b.name)),
    };
  }

  /** 5. Tasks by status (count per Kanban column, per project). */
  async tasksByStatus(caller: Caller) {
    const scope = await this.resolveScope(caller);
    const rows = await this.repo.countTasksByStage(caller.orgId, ids(scope));
    return {
      truncated: scope.truncated,
      projects: scope.projects.map((project) => {
        const stages = rows
          .filter((row) => row.projectId === project.id)
          .sort((a, b) => a.position - b.position)
          .map((row) => ({
            stageId: row.stageId,
            name: row.name,
            isDoneColumn: row.isDoneColumn,
            count: row.count,
          }));
        return {
          projectId: project.id,
          projectName: project.name,
          total: stages.reduce((sum, s) => sum + s.count, 0),
          stages,
        };
      }),
    };
  }

  private currentMonth(): string {
    return this.clock.now().toISOString().slice(0, 7);
  }

  /** Clients see only their own time entries; other roles see everyone's on visible projects. */
  private ownTimeOnly(caller: Caller): string | undefined {
    return caller.role === "client" ? caller.userId : undefined;
  }

  private async resolveScope(caller: Caller): Promise<ProjectScope> {
    if (caller.projectId) {
      const project = await this.projects.findProject(caller.orgId, caller.projectId);
      if (!project) {
        throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
      }
      if (!seesAllProjects(caller.role)) {
        const member = await this.projects.findProjectMember(
          caller.orgId,
          caller.projectId,
          caller.userId,
        );
        if (!member) {
          throw new AppError(ErrorCode.PROJECT_NOT_FOUND, "Project not found", 404);
        }
      }
      return { projects: [{ id: project.id, name: project.name }], truncated: false };
    }
    const rows = await this.repo.listVisibleProjects(
      caller.orgId,
      seesAllProjects(caller.role) ? null : caller.userId,
      REPORT_PROJECT_CAP + 1,
    );
    return {
      projects: rows.slice(0, REPORT_PROJECT_CAP),
      truncated: rows.length > REPORT_PROJECT_CAP,
    };
  }
}

function ids(scope: ProjectScope): string[] {
  return scope.projects.map((p) => p.id);
}
