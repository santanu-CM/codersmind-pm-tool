import type { BoardData, BoardTask, TaskPriority } from "../board/api";
import { todayCalendarDate } from "../board/dates";

export type TableRow = BoardTask & {
  listId: string;
  listName: string;
  listPosition: number;
};

export type DueFilter = "all" | "overdue" | "hasDate" | "none";
export type AssigneeFilter = "all" | "unassigned" | string;
export type PriorityFilter = "all" | TaskPriority;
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
    })),
  );
}

export function filterRows(
  rows: TableRow[],
  filters: {
    listId: string;
    assignee: AssigneeFilter;
    priority: PriorityFilter;
    due: DueFilter;
  },
  today: string,
): TableRow[] {
  return rows.filter((row) => {
    if (filters.listId !== "all" && row.listId !== filters.listId) {
      return false;
    }
    if (filters.assignee === "unassigned") {
      if (row.assigneeUserId !== null) {
        return false;
      }
    } else if (filters.assignee !== "all" && row.assigneeUserId !== filters.assignee) {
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
    if (filters.due === "overdue" && (!row.dueDate || row.dueDate >= today)) {
      return false;
    }
    return true;
  });
}

export function sortRows(rows: TableRow[], key: SortKey | null, dir: SortDir): TableRow[] {
  const copy = [...rows];
  if (!key) {
    copy.sort((a, b) => a.listPosition - b.listPosition || a.position - b.position || a.number - b.number);
    return copy;
  }
  const mul = dir === "asc" ? 1 : -1;
  copy.sort((a, b) => {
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
  });
  return copy;
}

export function visibleRows(
  board: BoardData,
  filters: {
    listId: string;
    assignee: AssigneeFilter;
    priority: PriorityFilter;
    due: DueFilter;
  },
  sortKey: SortKey | null,
  sortDir: SortDir,
  timeZone: string,
): { all: TableRow[]; visible: TableRow[] } {
  const all = flattenBoard(board);
  const today = todayCalendarDate(timeZone);
  const visible = sortRows(filterRows(all, filters, today), sortKey, sortDir);
  return { all, visible };
}
