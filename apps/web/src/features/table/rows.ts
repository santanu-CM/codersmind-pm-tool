import type { BoardData, BoardTask, TaskPriority } from "../board/api";
import { todayCalendarDate } from "../board/dates";

export type TableRow = BoardTask & {
  listId: string;
  listName: string;
  listPosition: number;
  isDoneColumn: boolean;
};

export type TableTreeRow = TableRow & {
  depth: number;
  hasChildren: boolean;
};

export type DueFilter = "all" | "overdue" | "hasDate" | "none";
export type AssigneeFilter = "all" | "unassigned" | string;
export type PriorityFilter = "all" | TaskPriority;
/** Stage/column filter — named status in the UI (not Task List). */
export type StatusFilter = "all" | string;
export type SortKey = "title" | "dueDate" | "priority";
export type SortDir = "asc" | "desc";

const PRIORITY_RANK: Record<TaskPriority, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
};

export function flattenBoard(board: BoardData): TableRow[] {
  return board.lists.flatMap((list) =>
    list.tasks.map((task) => ({
      ...task,
      listId: list.id,
      listName: list.name,
      listPosition: list.position,
      isDoneColumn: list.isDoneColumn,
    })),
  );
}

export function filterRows(
  rows: TableRow[],
  filters: {
    statusId: StatusFilter;
    assignee: AssigneeFilter;
    priority: PriorityFilter;
    due: DueFilter;
  },
  today: string,
): TableRow[] {
  return rows.filter((row) => {
    if (filters.statusId !== "all" && row.listId !== filters.statusId) {
      return false;
    }
    if (filters.assignee === "unassigned") {
      if (row.assigneeUserIds.length > 0) {
        return false;
      }
    } else if (filters.assignee !== "all" && !row.assigneeUserIds.includes(filters.assignee)) {
      return false;
    }
    if (filters.priority !== "all" && row.priority !== filters.priority) {
      return false;
    }
    if (filters.due === "none" && row.dueDate) {
      return false;
    }
    if (filters.due === "hasDate" && !row.dueDate) {
      return false;
    }
    // Overdue = past due date and not completed (done-stage / completedAt).
    // Matches job-service due-date scan which excludes completed_at IS NOT NULL.
    if (filters.due === "overdue") {
      if (!row.dueDate || row.dueDate >= today || row.completedAt || row.isDoneColumn) {
        return false;
      }
    }
    return true;
  });
}

function compareRows(a: TableRow, b: TableRow, key: SortKey | null, dir: SortDir): number {
  if (!key) {
    return a.listPosition - b.listPosition || a.position - b.position || a.number - b.number;
  }
  const mul = dir === "asc" ? 1 : -1;
  let cmp = 0;
  if (key === "title") {
    cmp = a.title.localeCompare(b.title);
  } else if (key === "dueDate") {
    if (!a.dueDate && !b.dueDate) {
      cmp = 0;
    } else if (!a.dueDate) {
      return 1;
    } else if (!b.dueDate) {
      return -1;
    } else {
      cmp = a.dueDate.localeCompare(b.dueDate);
    }
  } else {
    cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  }
  if (cmp !== 0) {
    return cmp * mul;
  }
  return a.listPosition - b.listPosition || a.position - b.position;
}

export function sortRows(rows: TableRow[], key: SortKey | null, dir: SortDir): TableRow[] {
  return [...rows].sort((a, b) => compareRows(a, b, key, dir));
}

/**
 * Tree takes precedence over flat sort: sort roots, then siblings under each parent.
 * Orphaned subtasks (parent not in the filtered set) render as roots.
 */
export function buildTreeRows(
  filtered: TableRow[],
  sortKey: SortKey | null,
  sortDir: SortDir,
  collapsed: Set<string>,
): TableTreeRow[] {
  const byId = new Map(filtered.map((row) => [row.id, row]));
  const children = new Map<string, TableRow[]>();
  const roots: TableRow[] = [];

  for (const row of filtered) {
    if (row.parentTaskId && byId.has(row.parentTaskId)) {
      const bucket = children.get(row.parentTaskId) ?? [];
      bucket.push(row);
      children.set(row.parentTaskId, bucket);
    } else {
      roots.push(row);
    }
  }

  for (const [, kids] of children) {
    kids.sort((a, b) => compareRows(a, b, sortKey, sortDir));
  }
  roots.sort((a, b) => compareRows(a, b, sortKey, sortDir));

  const out: TableTreeRow[] = [];
  for (const root of roots) {
    const kids = children.get(root.id) ?? [];
    out.push({ ...root, depth: 0, hasChildren: kids.length > 0 });
    if (kids.length === 0 || collapsed.has(root.id)) {
      continue;
    }
    for (const child of kids) {
      out.push({ ...child, depth: 1, hasChildren: false });
    }
  }
  return out;
}

export function visibleRows(
  board: BoardData,
  filters: {
    statusId: StatusFilter;
    assignee: AssigneeFilter;
    priority: PriorityFilter;
    due: DueFilter;
  },
  sortKey: SortKey | null,
  sortDir: SortDir,
  timeZone: string,
  collapsed: Set<string> = new Set(),
): { all: TableRow[]; visible: TableTreeRow[] } {
  const all = flattenBoard(board);
  const today = todayCalendarDate(timeZone);
  const filtered = filterRows(all, filters, today);
  const visible = buildTreeRows(filtered, sortKey, sortDir, collapsed);
  return { all, visible };
}
