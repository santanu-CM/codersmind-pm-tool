import { useCallback, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../auth/formErrors";
import { useAuth } from "../auth/AuthContext";
import {
  createTask,
  deleteTask,
  listLabels,
  listOrgMembers,
  type BoardData,
  type BoardTask,
} from "../board/api";
import { todayCalendarDate } from "../board/dates";
import { canCreateTasks } from "../board/permissions";
import {
  createErrorMessage,
  deleteErrorMessage,
} from "../board/useBoard";
import { useTaskLists } from "../projects/useTaskLists";
import { useOrg } from "../shell/OrgContext";
import { useProject } from "../shell/ProjectContext";
import { TaskDetailPanel } from "../task-detail/TaskDetailPanel";
import { listProjectTasks, TABLE_PAGE_SIZE, tableTasksQueryPrefix } from "./api";
import { TableView } from "./TableView";
import type {
  AssigneeFilter,
  DueFilter,
  PriorityFilter,
  SortDir,
  SortKey,
  StatusFilter,
} from "./rows";

export function TablePage() {
  const { t } = useTranslation("board");
  const { t: tc } = useTranslation("common");
  const { projectId: pathProjectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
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

  const [offset, setOffset] = useState(0);
  const [statusId, setStatusId] = useState<StatusFilter>("all");
  const [assignee, setAssignee] = useState<AssigneeFilter>("all");
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [due, setDue] = useState<DueFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const timeZone = user?.timezone ?? "UTC";
  const today = todayCalendarDate(timeZone);

  const resetPage = useCallback(() => setOffset(0), []);

  useEffect(() => {
    resetPage();
  }, [taskListFilter, statusId, assignee, priority, due, sortKey, sortDir, resetPage]);

  const { listsQuery } = useTaskLists(accessToken, orgId, pathProjectId ?? null);
  const defaultTaskListId =
    taskListFilter ??
    listsQuery.data?.[0]?.id ??
    null;

  const tasksQuery = useQuery({
    queryKey: [
      ...tableTasksQueryPrefix(orgId ?? "", pathProjectId ?? ""),
      {
        limit: TABLE_PAGE_SIZE,
        offset,
        taskListId: taskListFilter,
        stageId: statusId === "all" ? null : statusId,
        assignee: assignee === "all" ? null : assignee,
        priority: priority === "all" ? null : priority,
        due: due === "all" ? null : due,
        today: due === "overdue" ? today : null,
        sort: sortKey ?? "position",
        sortDir: sortKey ? sortDir : "asc",
      },
    ],
    queryFn: () =>
      listProjectTasks(accessToken!, orgId!, pathProjectId!, {
        limit: TABLE_PAGE_SIZE,
        offset,
        taskListId: taskListFilter,
        stageId: statusId === "all" ? null : statusId,
        assignee: assignee === "all" ? null : assignee,
        priority: priority === "all" ? null : priority,
        due: due === "all" ? null : due,
        today: due === "overdue" ? today : null,
        sort: sortKey ?? "position",
        sortDir: sortKey ? sortDir : "asc",
      }),
    enabled: Boolean(accessToken && orgId && pathProjectId),
    placeholderData: keepPreviousData,
  });

  const membersQuery = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => listOrgMembers(accessToken!, orgId!),
    enabled: Boolean(accessToken && orgId),
  });

  const labelsQuery = useQuery({
    queryKey: ["project-labels", orgId, pathProjectId],
    queryFn: () => listLabels(accessToken!, orgId!, pathProjectId!),
    enabled: Boolean(accessToken && orgId && pathProjectId),
  });

  const childrenQuery = useQuery({
    queryKey: ["project-task-children", orgId, pathProjectId, openTaskId],
    queryFn: () =>
      listProjectTasks(accessToken!, orgId!, pathProjectId!, {
        parentTaskId: openTaskId!,
        limit: 100,
        offset: 0,
      }),
    enabled: Boolean(accessToken && orgId && pathProjectId && openTaskId),
  });

  const createMutation = useMutation({
    mutationFn: (input: { title: string; stageId: string; taskListId: string }) =>
      createTask(accessToken!, orgId!, pathProjectId!, input),
    onSuccess: () => {
      if (orgId && pathProjectId) {
        void queryClient.invalidateQueries({ queryKey: tableTasksQueryPrefix(orgId, pathProjectId) });
        void queryClient.invalidateQueries({ queryKey: ["board", orgId, pathProjectId] });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (taskId: string) => deleteTask(accessToken!, orgId!, pathProjectId!, taskId),
    onSuccess: () => {
      if (orgId && pathProjectId) {
        void queryClient.invalidateQueries({ queryKey: tableTasksQueryPrefix(orgId, pathProjectId) });
        void queryClient.invalidateQueries({ queryKey: ["board", orgId, pathProjectId] });
      }
    },
  });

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

  const boardForPanel: BoardData | undefined = useMemo(() => {
    const stages = tasksQuery.data?.stages ?? [];
    const pageTasks = tasksQuery.data?.tasks ?? [];
    const childTasks = childrenQuery.data?.tasks ?? [];
    const byId = new Map<string, BoardTask>();
    for (const task of [...pageTasks, ...childTasks]) {
      byId.set(task.id, task);
    }
    const labels = labelsQuery.data ?? [];
    return {
      lists: stages.map((stage) => ({
        ...stage,
        tasks: [...byId.values()].filter((task) => task.stageId === stage.id),
      })),
      labels,
    };
  }, [tasksQuery.data, childrenQuery.data, labelsQuery.data]);

  const stackParentTitle = useMemo(() => {
    if (!stackSubtaskId || !stackTaskId || !boardForPanel) {
      return undefined;
    }
    for (const list of boardForPanel.lists) {
      const task = list.tasks.find((row) => row.id === stackTaskId);
      if (task) {
        return task.title;
      }
    }
    return undefined;
  }, [boardForPanel, stackSubtaskId, stackTaskId]);

  if (!pathProjectId) {
    return (
      <div className="px-8 py-10">
        <h1 className="text-heading font-semibold text-neutral-900">{t("noProjectTitle")}</h1>
        <p className="mt-2 text-body text-neutral-700">{t("noProjectBody")}</p>
      </div>
    );
  }

  if (tasksQuery.isPending && !tasksQuery.data) {
    return (
      <div className="px-8 py-10">
        <p className="text-body text-neutral-700">{t("table.loading")}</p>
      </div>
    );
  }

  if (tasksQuery.isError || !tasksQuery.data) {
    return (
      <div className="px-8 py-10">
        <h1 className="text-heading font-semibold text-neutral-900">{t("table.title")}</h1>
        <p className="mt-2 text-body text-danger" role="alert">
          {tasksQuery.error ? apiErrorMessage(tc, tasksQuery.error) : t("table.loadError")}
        </p>
      </div>
    );
  }

  const members = membersQuery.data ?? [];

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
          tasks={tasksQuery.data.tasks}
          stages={tasksQuery.data.stages}
          page={tasksQuery.data.page}
          members={members}
          timeZone={timeZone}
          role={org?.role}
          userId={user?.id}
          canCreate={canCreate && Boolean(defaultTaskListId)}
          createPending={createMutation.isPending}
          createError={
            createMutation.isError ? createErrorMessage(t, tc, createMutation.error) : undefined
          }
          statusId={statusId}
          assignee={assignee}
          priority={priority}
          due={due}
          sortKey={sortKey}
          sortDir={sortDir}
          onStatusIdChange={setStatusId}
          onAssigneeChange={setAssignee}
          onPriorityChange={setPriority}
          onDueChange={setDue}
          onSortChange={(key, dir) => {
            setSortKey(key);
            setSortDir(dir);
          }}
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
          onPagePrevious={() => setOffset((current) => Math.max(0, current - TABLE_PAGE_SIZE))}
          onPageNext={() => setOffset((current) => current + TABLE_PAGE_SIZE)}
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
          timeZone={timeZone}
          members={members}
          board={boardForPanel}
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
