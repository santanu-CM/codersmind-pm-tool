import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import { AddTaskForm } from "./AddTaskForm";
import type { BoardList, OrgMember } from "./api";
import { listDropId } from "./order";
import { TaskCard } from "./TaskCard";

export function BoardColumn({
  list,
  membersById,
  timeZone,
  canWrite,
  canCreate,
  createPending,
  createError,
  onCreate,
  onOpenTask,
}: {
  list: BoardList;
  membersById: Map<string, OrgMember>;
  timeZone: string;
  canWrite: boolean;
  canCreate: boolean;
  createPending: boolean;
  createError?: string;
  onCreate: (title: string) => Promise<void> | void;
  onOpenTask: (taskId: string) => void;
}) {
  const { t } = useTranslation("board");
  const { setNodeRef, isOver } = useDroppable({ id: listDropId(list.id), disabled: !canWrite });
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
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy} disabled={!canWrite}>
          {list.tasks.length === 0 ? (
            <p className="px-1 py-6 text-center text-caption text-neutral-500">{t("emptyColumn")}</p>
          ) : (
            list.tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                assignee={task.assigneeUserId ? membersById.get(task.assigneeUserId) : undefined}
                timeZone={timeZone}
                sortable={canWrite}
                onOpen={onOpenTask}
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
