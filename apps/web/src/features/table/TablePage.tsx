import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../auth/formErrors";
import { useAuth } from "../auth/AuthContext";
import { useBoard, createErrorMessage, deleteErrorMessage } from "../board/useBoard";
import type { BoardData, BoardTask } from "../board/api";
import { canCreateTasks } from "../board/permissions";
import { useTaskLists } from "../projects/useTaskLists";
import { useOrg } from "../shell/OrgContext";
import { useProject } from "../shell/ProjectContext";
import { TaskDetailPanel } from "../task-detail/TaskDetailPanel";
import { TableView } from "./TableView";

function findTaskTitle(board: BoardData, taskId: string): string | undefined {
  for (const list of board.lists) {
    const task = list.tasks.find((row) => row.id === taskId);
    if (task) {
      return task.title;
    }
  }
  return undefined;
}

export function TablePage() {
  const { t } = useTranslation("board");
  const { t: tc } = useTranslation("common");
  const { projectId: pathProjectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { accessToken, user } = useAuth();
  const { orgId, current: org, ready: orgReady } = useOrg();
  const { projectsResolved, projects, projectId, setProjectId } = useProject();
  const canCreate = canCreateTasks(org?.role);
  const stackTaskId = searchParams.get("task");
  const stackSubtaskId = searchParams.get("subtask");
  const openTaskId = stackSubtaskId ?? stackTaskId;
  const listParam = searchParams.get("list");
  const taskListFilter =
    listParam && listParam !== "all" ? listParam : null;
  const { boardQuery, membersQuery, createMutation, deleteMutation } = useBoard(
    accessToken,
    orgId,
    pathProjectId ?? null,
    taskListFilter,
  );
  const { listsQuery } = useTaskLists(accessToken, orgId, pathProjectId ?? null);
  const defaultTaskListId =
    taskListFilter ??
    listsQuery.data?.[0]?.id ??
    null;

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
      navigate(`/projects/${projectId}/tasks/table`, { replace: true });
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
        <p className="text-body text-neutral-700">{t("table.loading")}</p>
      </div>
    );
  }

  if (boardQuery.isError || !boardQuery.data) {
    return (
      <div className="px-8 py-10">
        <h1 className="text-heading font-semibold text-neutral-900">{t("table.title")}</h1>
        <p className="mt-2 text-body text-danger" role="alert">
          {boardQuery.error ? apiErrorMessage(tc, boardQuery.error) : t("table.loadError")}
        </p>
      </div>
    );
  }

  const stackParentTitle =
    stackSubtaskId && stackTaskId ? findTaskTitle(boardQuery.data, stackTaskId) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-3">
        <h1 className="text-heading font-semibold text-neutral-900">{t("table.title")}</h1>
      </div>
      {deleteMutation.isError ? (
        <p className="px-6 pt-3 text-caption text-danger" role="alert">
          {deleteErrorMessage(t, tc, deleteMutation.error)}
        </p>
      ) : null}
      <div className="min-h-0 flex-1">
        <TableView
          board={boardQuery.data}
          members={membersQuery.data ?? []}
          timeZone={user?.timezone ?? "UTC"}
          role={org?.role}
          userId={user?.id}
          canCreate={canCreate && Boolean(defaultTaskListId)}
          createPending={createMutation.isPending}
          createError={
            createMutation.isError ? createErrorMessage(t, tc, createMutation.error) : undefined
          }
          onCreate={async (stageId, title) => {
            if (!defaultTaskListId) {
              return;
            }
            await createMutation.mutateAsync({
              title,
              stageId,
              taskListId: defaultTaskListId,
            });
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
          taskLists={listsQuery.data ?? []}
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
