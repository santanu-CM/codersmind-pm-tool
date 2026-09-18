import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import { AddTaskForm } from "./AddTaskForm";
import type { BoardList, BoardTask, OrgMember } from "./api";
import { listDropId } from "./order";
import { canMutateTask } from "./permissions";
import { TaskCard } from "./TaskCard";

export function BoardColumn({
  list,
  membersById,
  titlesById,
  timeZone,
  canCreate,
  canDrag,
  userId,
  role,
  createPending,
  createError,
  onCreate,
  onOpenTask,
  onDeleteTask,
}: {
  list: BoardList;
  membersById: Map<string, OrgMember>;
  titlesById: Map<string, string>;
  timeZone: string;
  canCreate: boolean;
  canDrag: boolean;
  userId: string | undefined;
  role: string | undefined;
  createPending: boolean;
  createError?: string;
  onCreate: (title: string) => Promise<void> | void;
  onOpenTask: (taskId: string) => void;
  onDeleteTask: (task: BoardTask) => void;
}) {
  const { t } = useTranslation("board");
  const { setNodeRef, isOver } = useDroppable({ id: listDropId(list.id), disabled: !canDrag });
  const taskIds = list.tasks.map((task) => task.id);

  return (
    <section
      className={`flex w-72 shrink-0 flex-col border border-neutral-200 bg-neutral-50 ${
        isOver ? "border-brand-400" : ""
      }`}
    >
      <header className="border-b border-neutral-200 px-3 py-2">
        <h2 className="text-label font-medium text-neutral-900">{list.name}</h2>
        <p className="text-caption text-neutral-500">{list.tasks.length}</p>
      </header>
      <div ref={setNodeRef} className="flex min-h-40 flex-1 flex-col gap-2 px-2 py-2">
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy} disabled={!canDrag}>
          {list.tasks.length === 0 ? (
            <p className="px-1 py-6 text-center text-caption text-neutral-500">{t("emptyColumn")}</p>
          ) : (
            list.tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                assignees={task.assigneeUserIds
                  .map((id) => membersById.get(id))
                  .filter((m): m is OrgMember => Boolean(m))}
                timeZone={timeZone}
                parentTitle={task.parentTaskId ? titlesById.get(task.parentTaskId) : undefined}
                role={role}
                userId={userId}
                sortable={canMutateTask(role, userId, task.createdByUserId)}
                onOpen={onOpenTask}
                onDelete={onDeleteTask}
              />
            ))
          )}
        </SortableContext>
        {canCreate ? (
          <AddTaskForm
            listId={list.id}
            onSubmit={onCreate}
            pending={createPending}
            error={createError}
          />
        ) : null}
      </div>
    </section>
  );
}
