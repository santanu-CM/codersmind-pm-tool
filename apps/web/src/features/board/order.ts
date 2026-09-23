import type { BoardData, BoardTask } from "./api";

export const listDropId = (listId: string) => `list:${listId}`;

export function parseListDropId(id: string): string | null {
  return id.startsWith("list:") ? id.slice(5) : null;
}

/** Sortable id for a Kanban column (distinct from task UUIDs and list drop ids). */
export const columnSortId = (listId: string) => `col:${listId}`;

export function parseColumnSortId(id: string): string | null {
  return id.startsWith("col:") ? id.slice(4) : null;
}

export type ComputedMove = {
  taskId: string;
  taskListId: string;
  index: number;
};

function listOfTask(board: BoardData, taskId: string) {
  return board.lists.find((list) => list.tasks.some((task) => task.id === taskId));
}

function arrayMove(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export type ColumnOrder = Record<string, string[]>;

export function columnsFromBoard(board: BoardData): ColumnOrder {
  return Object.fromEntries(board.lists.map((list) => [list.id, list.tasks.map((task) => task.id)]));
}

export function findListIdForItem(columns: ColumnOrder, id: string): string | undefined {
  const parsed = parseListDropId(id);
  if (parsed && parsed in columns) {
    return parsed;
  }
  if (id in columns) {
    return id;
  }
  return Object.keys(columns).find((listId) => columns[listId].includes(id));
}

function sameOrder(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export function moveItemInColumns(columns: ColumnOrder, activeId: string, overId: string): ColumnOrder | null {
  const from = findListIdForItem(columns, activeId);
  const to = findListIdForItem(columns, overId);
  if (!from || !to) {
    return null;
  }
  const fromIds = columns[from];
  const toIds = columns[to];
  const fromIndex = fromIds.indexOf(activeId);
  if (fromIndex < 0) {
    return null;
  }

  const overIsList = Boolean(parseListDropId(overId)) || overId === to;
  if (from === to) {
    if (overIsList) {
      return null;
    }
    const overIndex = toIds.indexOf(overId);
    if (overIndex < 0 || overIndex === fromIndex) {
      return null;
    }
    const next = arrayMove(fromIds, fromIndex, overIndex);
    if (sameOrder(fromIds, next)) {
      return null;
    }
    return { ...columns, [from]: next };
  }

  const nextFrom = fromIds.filter((id) => id !== activeId);
  const nextTo = toIds.filter((id) => id !== activeId);
  const insertAt = overIsList ? nextTo.length : toIds.indexOf(overId);
  if (insertAt < 0) {
    return null;
  }
  nextTo.splice(Math.min(insertAt, nextTo.length), 0, activeId);
  return { ...columns, [from]: nextFrom, [to]: nextTo };
}

export function computedMoveFromColumns(
  origin: ColumnOrder,
  next: ColumnOrder,
  taskId: string,
): ComputedMove | null {
  const destListId = findListIdForItem(next, taskId);
  if (!destListId) {
    return null;
  }
  const index = next[destListId].indexOf(taskId);
  if (index < 0) {
    return null;
  }
  const originListId = findListIdForItem(origin, taskId);
  const originIndex = originListId ? origin[originListId].indexOf(taskId) : -1;
  if (originListId === destListId && originIndex === index) {
    return null;
  }
  return { taskId, taskListId: destListId, index };
}

export function computeMove(board: BoardData, activeId: string, overId: string): ComputedMove | null {
  const source = listOfTask(board, activeId);
  const destListId = parseListDropId(overId) ?? listOfTask(board, overId)?.id;
  if (!source || !destListId) {
    return null;
  }
  const dest = board.lists.find((list) => list.id === destListId);
  if (!dest) {
    return null;
  }

  const sourceIds = source.tasks.map((task) => task.id);
  const destIds = dest.tasks.map((task) => task.id);
  const activeIndex = sourceIds.indexOf(activeId);
  if (activeIndex < 0) {
    return null;
  }

  let nextDestIds: string[];
  if (source.id === dest.id) {
    const overIndex = parseListDropId(overId) ? destIds.length - 1 : destIds.indexOf(overId);
    if (overIndex < 0) {
      return null;
    }
    nextDestIds = arrayMove(destIds, activeIndex, overIndex);
  } else {
    nextDestIds = destIds.filter((id) => id !== activeId);
    const insertAt = parseListDropId(overId) ? nextDestIds.length : destIds.indexOf(overId);
    if (insertAt < 0) {
      return null;
    }
    nextDestIds.splice(insertAt, 0, activeId);
  }

  const index = nextDestIds.indexOf(activeId);
  if (index < 0) {
    return null;
  }
  if (source.id === dest.id && index === activeIndex) {
    return null;
  }
  return { taskId: activeId, taskListId: dest.id, index };
}

export function applyTaskMove(board: BoardData, move: ComputedMove): BoardData {
  let moving: BoardTask | undefined;
  const stripped = board.lists.map((list) => {
    const kept = list.tasks.filter((task) => {
      if (task.id === move.taskId) {
        moving = task;
        return false;
      }
      return true;
    });
    return { ...list, tasks: kept };
  });
  if (!moving) {
    return board;
  }
  const relocated = { ...moving, taskListId: move.taskListId };
  return {
    ...board,
    lists: stripped.map((list) => {
      if (list.id !== move.taskListId) {
        return list;
      }
      const tasks = [...list.tasks];
      const index = Math.max(0, Math.min(move.index, tasks.length));
      tasks.splice(index, 0, relocated);
      return { ...list, tasks };
    }),
  };
}

export function mergeMovedTask(board: BoardData, moved: BoardTask): BoardData {
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      tasks: list.tasks.map((task) => (task.id === moved.id ? { ...task, ...moved } : task)),
    })),
  };
}

export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
