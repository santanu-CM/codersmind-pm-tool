import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../auth/formErrors";
import { useAuth } from "../auth/AuthContext";
import { useOrg } from "../shell/OrgContext";
import { useProject } from "../shell/ProjectContext";
import { TaskDetailPanel } from "../task-detail/TaskDetailPanel";
import { BoardView } from "./BoardView";
import { canCreateTasks, canWriteTasks } from "./permissions";
import { createErrorMessage, moveErrorMessage, useBoard } from "./useBoard";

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
  const openTaskId = searchParams.get("task");
  const { boardQuery, membersQuery, moveMutation, createMutation } = useBoard(
    accessToken,
    orgId,
    pathProjectId ?? null,
  );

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
      navigate(`/projects/${projectId}/board`, { replace: true });
      return;
    }
    navigate("/", { replace: true });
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
      <div className="min-h-0 flex-1">
        <BoardView
          board={boardQuery.data}
          members={membersQuery.data ?? []}
          timeZone={user?.timezone ?? "UTC"}
          canWrite={canWrite}
          canCreate={canCreate}
          userId={user?.id}
          role={org?.role}
          createPending={createMutation.isPending}
          createError={
            createMutation.isError ? createErrorMessage(t, tc, createMutation.error) : undefined
          }
          onCreate={async (taskListId, title) => {
            await createMutation.mutateAsync({ title, taskListId });
          }}
          onMove={(move) => {
            moveMutation.mutate(move);
          }}
          onOpenTask={(taskId) => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set("task", taskId);
                return next;
              },
              { replace: false },
            );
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
          onClose={() => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.delete("task");
                return next;
              },
              { replace: true },
            );
          }}
          onOpenTask={(taskId) => {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set("task", taskId);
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
