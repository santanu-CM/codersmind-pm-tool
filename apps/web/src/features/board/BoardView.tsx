import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BoardData, BoardTask, OrgMember } from "./api";
import { BoardColumn } from "./BoardColumn";
import {
  columnsFromBoard,
  computedMoveFromColumns,
  moveItemInColumns,
  parseListDropId,
  type ColumnOrder,
  type ComputedMove,
} from "./order";
import { TaskCardFace } from "./TaskCard";

const collisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
  const cardHits = hits.filter((hit) => !parseListDropId(String(hit.id)));
  if (cardHits.length > 0) {
    return cardHits;
  }
  if (hits.length > 0) {
    return hits;
  }
  return closestCorners(args);
};

function findTask(board: BoardData, taskId: string): BoardTask | undefined {
  for (const list of board.lists) {
    const task = list.tasks.find((row) => row.id === taskId);
    if (task) {
      return task;
    }
  }
  return undefined;
}

export function BoardView({
  board,
  members,
  timeZone,
  canWrite,
  canCreate,
  userId,
  role,
  createPending,
  createError,
  onCreate,
  onMove,
  onOpenTask,
  onDeleteTask,
}: {
  board: BoardData;
  members: OrgMember[];
  timeZone: string;
  canWrite: boolean;
  canCreate: boolean;
  userId: string | undefined;
  role: string | undefined;
  createPending: boolean;
  createError?: string;
  onCreate: (taskListId: string, title: string) => Promise<void> | void;
  onMove: (move: ComputedMove) => void;
  onOpenTask: (taskId: string) => void;
  onDeleteTask: (task: BoardTask) => void;
}) {
  const { t } = useTranslation("board");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ColumnOrder | null>(null);
  const originRef = useRef<ColumnOrder | null>(null);
  const draftRef = useRef<ColumnOrder | null>(null);

  const skipClickRef = useRef(false);
  const writeDraft = (next: ColumnOrder | null) => {
    draftRef.current = next;
    setDraft(next);
  };
  const membersById = useMemo(
    () => new Map(members.map((member) => [member.userId, member])),
    [members],
  );
  const taskById = useMemo(() => {
    const map = new Map<string, BoardTask>();
    for (const list of board.lists) {
      for (const task of list.tasks) {
        map.set(task.id, task);
      }
    }
    return map;
  }, [board]);
  const titlesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of taskById.values()) {
      map.set(task.id, task.title);
    }
    return map;
  }, [taskById]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const openTask = (id: string) => {
    if (skipClickRef.current) {
      return;
    }
    onOpenTask(id);
  };
  const activeTask = activeId ? taskById.get(activeId) ?? findTask(board, activeId) : undefined;
  const lists = board.lists.map((list) => ({
    ...list,
    tasks: (draft?.[list.id] ?? list.tasks.map((task) => task.id))
      .map((id) => taskById.get(id))
      .filter((task): task is BoardTask => Boolean(task)),
  }));

  const columns = lists.map((list) => (
    <BoardColumn
      key={list.id}
      list={list}
      membersById={membersById}
      titlesById={titlesById}
      timeZone={timeZone}
      canCreate={canCreate}
      canDrag={canWrite || canCreate}
      userId={userId}
      role={role}
      createPending={createPending}
      createError={createError}
      onCreate={(title) => onCreate(list.id, title)}
      onOpenTask={openTask}
      onDeleteTask={onDeleteTask}
    />
  ));

  const canReorder = canWrite || canCreate;

  if (board.lists.length === 0) {
    return (
      <div className="px-8 py-10">
        <h2 className="text-heading font-semibold text-neutral-900">{t("noListsTitle")}</h2>
        <p className="mt-2 text-body text-neutral-700">{t("noListsBody")}</p>
      </div>
    );
  }

  if (!canReorder) {
    return <div className="flex h-full gap-4 overflow-x-auto px-6 py-6">{columns}</div>;
  }

  const handleDragStart = (event: DragStartEvent) => {
    skipClickRef.current = true;
    const origin = columnsFromBoard(board);
    originRef.current = origin;
    writeDraft(origin);
    setActiveId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    const overId = event.over?.id;
    if (!overId) {
      return;
    }
    const current = draftRef.current ?? columnsFromBoard(board);
    const next = moveItemInColumns(current, String(event.active.id), String(overId));
    if (next) {
      writeDraft(next);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const origin = originRef.current ?? columnsFromBoard(board);
    let next = draftRef.current ?? origin;
    const overId = event.over ? String(event.over.id) : null;
    if (overId && !parseListDropId(overId)) {
      next = moveItemInColumns(next, String(event.active.id), overId) ?? next;
    }
    const move = computedMoveFromColumns(origin, next, String(event.active.id));
    if (move) {
      onMove(move);
    }
    originRef.current = null;
    writeDraft(null);
    setActiveId(null);
    window.setTimeout(() => {
      skipClickRef.current = false;
    }, 0);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragCancel={() => {
        originRef.current = null;
        writeDraft(null);
        setActiveId(null);
        skipClickRef.current = false;
      }}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-full gap-4 overflow-x-auto px-6 py-6">{columns}</div>
      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <TaskCardFace
            task={activeTask}
            assignees={activeTask.assigneeUserIds
              .map((id) => membersById.get(id))
              .filter((m): m is NonNullable<typeof m> => Boolean(m))}
            timeZone={timeZone}
            parentTitle={
              activeTask.parentTaskId ? titlesById.get(activeTask.parentTaskId) : undefined
            }
            overlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
