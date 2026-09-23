import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../auth/formErrors";
import { useAuth } from "../auth/AuthContext";
import { useOrg } from "../shell/OrgContext";
import { useProject } from "../shell/ProjectContext";
import { TaskDetailPanel } from "../task-detail/TaskDetailPanel";
import { BoardView } from "./BoardView";
import type { BoardData, BoardTask } from "./api";
import { canCreateTasks, canManageTaskLists, canWriteTasks } from "./permissions";
import {
  createErrorMessage,
  deleteErrorMessage,
  listManageErrorMessage,
  moveErrorMessage,
  useBoard,
} from "./useBoard";

function findTaskTitle(board: BoardData, taskId: string): string | undefined {
  for (const list of board.lists) {
    const task = list.tasks.find((row) => row.id === taskId);
    if (task) {
      return task.title;
    }
  }
  return undefined;
}

export function BoardPage() {
  const { t } = useTranslation("board");
  const { t: tc } = useTranslation("common");
  const { projectId: pathProjectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { accessToken, user } = useAuth();
  const { orgId, current: org, ready: orgReady } = useOrg();
  const { projectsResolved, projects, projectId, setProjectId } = useProject();
  const canWrite = canWriteTasks(org?.role);
  const canCreate = canCreateTasks(org?.role);
  const canManageLists = canManageTaskLists(org?.role);
  const stackTaskId = searchParams.get("task");
  const stackSubtaskId = searchParams.get("subtask");
  const openTaskId = stackSubtaskId ?? stackTaskId;
  const {
    boardQuery,
    membersQuery,
    moveMutation,
    createMutation,
    deleteMutation,
    createListMutation,
    renameListMutation,
    deleteListMutation,
    reorderListsMutation,
  } = useBoard(accessToken, orgId, pathProjectId ?? null);

  useEffect(() => {
    if (!orgReady || !projectsResolved || !pathProjectId) {
      return;
    }
    if (!orgId) {
      navigate("/", { replace: true });
      return;
    }
    if (projects.some((project) => project.id === pathProjectId)) {
      if (projectId !== pathProjectId) {
        setProjectId(pathProjectId);
      }
      return;
    }
    if (projectId) {
      navigate(`/projects/${projectId}/tasks/board`, { replace: true });
      return;
    }
    navigate("/projects", { replace: true });
  }, [orgReady, orgId, pathProjectId, projectsResolved, projects, projectId, setProjectId, navigate]);

  if (!pathProjectId) {
    return (
      <div className="px-8 py-10">
        <h1 className="text-heading font-semibold text-neutral-900">{t("noProjectTitle")}</h1>
        <p className="mt-2 text-body text-neutral-700">{t("noProjectBody")}</p>
      </div>
    );
  }

  if (boardQuery.isPending) {
    return (
      <div className="px-8 py-10">
        <p className="text-body text-neutral-700">{t("loading")}</p>
      </div>
    );
  }

  if (boardQuery.isError || !boardQuery.data) {
    return (
      <div className="px-8 py-10">
        <h1 className="text-heading font-semibold text-neutral-900">{t("title")}</h1>
        <p className="mt-2 text-body text-danger" role="alert">
          {boardQuery.error ? apiErrorMessage(tc, boardQuery.error) : t("loadError")}
        </p>
      </div>
    );
  }

  const stackParentTitle =
    stackSubtaskId && stackTaskId ? findTaskTitle(boardQuery.data, stackTaskId) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-3">
        <h1 className="text-heading font-semibold text-neutral-900">{t("title")}</h1>
      </div>
      {moveMutation.isError ? (
        <p className="px-6 pt-3 text-caption text-danger" role="alert">
          {moveErrorMessage(t, tc, moveMutation.error)}
        </p>
      ) : null}
      {deleteMutation.isError ? (
        <p className="px-6 pt-3 text-caption text-danger" role="alert">
          {deleteErrorMessage(t, tc, deleteMutation.error)}
        </p>
      ) : null}
      {reorderListsMutation.isError ? (
        <p className="px-6 pt-3 text-caption text-danger" role="alert">
          {listManageErrorMessage(t, tc, reorderListsMutation.error, "listReorderFailed")}
        </p>
      ) : null}
      <div className="min-h-0 flex-1">
        <BoardView
          board={boardQuery.data}
          members={membersQuery.data ?? []}
          timeZone={user?.timezone ?? "UTC"}
          canWrite={canWrite}
          canCreate={canCreate}
          canManageLists={canManageLists}
          userId={user?.id}
          role={org?.role}
          createPending={createMutation.isPending}
          createError={
            createMutation.isError ? createErrorMessage(t, tc, createMutation.error) : undefined
          }
          createListPending={createListMutation.isPending}
          createListError={
            createListMutation.isError
              ? listManageErrorMessage(t, tc, createListMutation.error, "listCreateFailed")
              : undefined
          }
          renameListPending={renameListMutation.isPending}
          renameListError={
            renameListMutation.isError
              ? listManageErrorMessage(t, tc, renameListMutation.error, "listRenameFailed")
              : undefined
          }
          renameListTargetId={renameListMutation.variables?.taskListId ?? null}
          deleteListPending={deleteListMutation.isPending}
          deleteListError={
            deleteListMutation.isError
              ? listManageErrorMessage(t, tc, deleteListMutation.error, "listDeleteFailed")
              : undefined
          }
          deleteListTargetId={deleteListMutation.variables ?? null}
          onCreate={async (taskListId, title) => {
            await createMutation.mutateAsync({ title, taskListId });
          }}
          onCreateList={async (name) => {
            await createListMutation.mutateAsync(name);
          }}
          onRenameList={async (taskListId, name) => {
            await renameListMutation.mutateAsync({ taskListId, name });
          }}
          onDeleteList={async (taskListId) => {
            await deleteListMutation.mutateAsync(taskListId);
          }}
          onClearDeleteListError={() => {
            deleteListMutation.reset();
          }}
          onReorderLists={(orderedIds) => {
            reorderListsMutation.mutate(orderedIds);
          }}
          onMove={(move) => {
            moveMutation.mutate(move);
          }}
          onOpenTask={(taskId) => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set("task", taskId);
                next.delete("subtask");
                return next;
              },
              { replace: false },
            );
          }}
          onDeleteTask={(task: BoardTask) => {
            if (!window.confirm(t("taskActions.deleteConfirm", { title: task.title }))) {
              return;
            }
            void deleteMutation.mutateAsync(task.id).then(() => {
              setSearchParams(
                (current) => {
                  const next = new URLSearchParams(current);
                  if (next.get("task") === task.id || next.get("subtask") === task.id) {
                    next.delete("task");
                    next.delete("subtask");
                  }
                  return next;
                },
                { replace: true },
              );
            });
          }}
        />
      </div>
      {openTaskId && accessToken && orgId && pathProjectId && user ? (
        <TaskDetailPanel
          accessToken={accessToken}
          orgId={orgId}
          projectId={pathProjectId}
          taskId={openTaskId}
          role={org?.role}
          userId={user.id}
          timeZone={user.timezone ?? "UTC"}
          members={membersQuery.data ?? []}
          board={boardQuery.data}
          stackParentTitle={stackSubtaskId ? stackParentTitle : undefined}
          onClose={() => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.delete("task");
                next.delete("subtask");
                return next;
              },
              { replace: true },
            );
          }}
          onOpenSubtask={(subtaskId) => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set("subtask", subtaskId);
                return next;
              },
              { replace: true },
            );
          }}
          onBackToParent={() => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.delete("subtask");
                return next;
              },
              { replace: true },
            );
          }}
        />
      ) : null}
    </div>
  );
}
