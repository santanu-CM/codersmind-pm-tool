import { useCallback, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { GripVertical, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ActionsMenu } from "../shell/ActionsMenu";
import { useDismiss } from "../shell/useDismiss";
import { AddTaskForm } from "./AddTaskForm";
import type { BoardList, BoardTask, OrgMember } from "./api";
import { columnSortId, listDropId } from "./order";
import { canMutateTask } from "./permissions";
import { TaskCard } from "./TaskCard";
import { resolveAvatarPeople } from "./UserAvatar";

export function BoardColumn({
  list,
  membersById,
  titlesById,
  timeZone,
  canCreate,
  canDrag,
  canManageLists,
  listCount,
  userId,
  role,
  createPending,
  createError,
  renamePending,
  renameError,
  deletePending,
  deleteError,
  onCreate,
  onRename,
  onDeleteList,
  onClearDeleteError,
  onOpenTask,
  onDeleteTask,
}: {
  list: BoardList;
  membersById: Map<string, OrgMember>;
  titlesById: Map<string, string>;
  timeZone: string;
  canCreate: boolean;
  canDrag: boolean;
  canManageLists: boolean;
  listCount: number;
  userId: string | undefined;
  role: string | undefined;
  createPending: boolean;
  createError?: string;
  renamePending: boolean;
  renameError?: string;
  deletePending: boolean;
  deleteError?: string;
  onCreate: (title: string) => Promise<void> | void;
  onRename: (name: string) => Promise<void> | void;
  onDeleteList: () => Promise<void> | void;
  onClearDeleteError: () => void;
  onOpenTask: (taskId: string) => void;
  onDeleteTask: (task: BoardTask) => void;
}) {
  const { t } = useTranslation("board");
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: listDropId(list.id),
    disabled: !canDrag,
  });
  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: columnSortId(list.id),
    disabled: !canManageLists,
    data: { type: "column" as const, listId: list.id },
  });

  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(list.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  const closeConfirm = useCallback(() => {
    setConfirmDelete(false);
    onClearDeleteError();
  }, [onClearDeleteError]);
  useDismiss(confirmDelete, closeConfirm, confirmRef);

  const taskIds = list.tasks.map((task) => task.id);
  const canDeleteList = canManageLists && listCount > 1;

  const commitRename = () => {
    const next = draftName.trim();
    if (!next || next === list.name || renamePending) {
      setDraftName(list.name);
      setEditing(false);
      return;
    }
    void Promise.resolve(onRename(next))
      .then(() => {
        setEditing(false);
      })
      .catch(() => undefined);
  };

  return (
    <section
      ref={setSortableRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className={`flex w-72 shrink-0 flex-col border border-neutral-200 bg-neutral-50 ${
        isOver ? "border-brand-400" : ""
      }`}
    >
      <header className="flex items-start gap-1 border-b border-neutral-200 px-2 py-2">
        {canManageLists ? (
          <button
            type="button"
            className="mt-0.5 inline-flex h-6 w-6 shrink-0 cursor-grab items-center justify-center text-neutral-400 hover:text-neutral-700 active:cursor-grabbing"
            aria-label={t("listActions.drag")}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={14} strokeWidth={2} aria-hidden />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          {editing && canManageLists ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                commitRename();
              }}
            >
              <label className="sr-only" htmlFor={`rename-list-${list.id}`}>
                {t("renameListPlaceholder")}
              </label>
              <input
                id={`rename-list-${list.id}`}
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setDraftName(list.name);
                    setEditing(false);
                  }
                }}
                autoFocus
                maxLength={120}
                disabled={renamePending}
                className="field w-full py-0.5 text-label font-medium"
              />
              {renameError ? (
                <p className="mt-1 text-caption text-danger" role="alert">
                  {renameError}
                </p>
              ) : null}
            </form>
          ) : (
            <button
              type="button"
              className={`block w-full truncate text-left text-label font-medium text-neutral-900 ${
                canManageLists ? "hover:text-brand-600" : "cursor-default"
              }`}
              disabled={!canManageLists}
              onClick={() => {
                if (!canManageLists) {
                  return;
                }
                setDraftName(list.name);
                setEditing(true);
              }}
            >
              {list.name}
            </button>
          )}
          <p className="text-caption text-neutral-500">{list.tasks.length}</p>
        </div>
        {canManageLists ? (
          <ActionsMenu
            label={t("listActions.menu")}
            items={[
              {
                id: "delete",
                label: t("listActions.delete"),
                icon: Trash2,
                danger: true,
                onSelect: () => {
                  onClearDeleteError();
                  setConfirmDelete(true);
                },
              },
            ]}
          />
        ) : null}
      </header>

      {confirmDelete ? (
        <div
          ref={confirmRef}
          data-overlay-root
          role="alertdialog"
          aria-labelledby={`delete-list-${list.id}`}
          className="space-y-2 border-b border-neutral-200 bg-neutral-50 px-3 py-2"
        >
          <p id={`delete-list-${list.id}`} className="text-caption text-neutral-800">
            {canDeleteList
              ? t("listActions.deleteConfirm", { name: list.name })
              : t("listActions.deleteLastBlocked")}
          </p>
          {deleteError ? (
            <p className="text-caption text-danger" role="alert">
              {deleteError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="px-2 py-1 text-caption text-neutral-600 hover:text-neutral-900"
              disabled={deletePending}
              onClick={closeConfirm}
            >
              {t("listActions.deleteCancel")}
            </button>
            {canDeleteList ? (
              <button
                type="button"
                className="px-2 py-1 text-caption font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                disabled={deletePending}
                onClick={() => {
                  void Promise.resolve(onDeleteList())
                    .then(() => {
                      setConfirmDelete(false);
                    })
                    .catch(() => undefined);
                }}
              >
                {t("listActions.deleteConfirmAction")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div ref={setDropRef} className="flex min-h-40 flex-1 flex-col gap-2 px-2 py-2">
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy} disabled={!canDrag}>
          {list.tasks.length === 0 ? (
            <p className="px-1 py-6 text-center text-caption text-neutral-500">{t("emptyColumn")}</p>
          ) : (
            list.tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                assignees={resolveAvatarPeople(task.assigneeUserIds, membersById)}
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
