import { apiRequest } from "../../lib/api";

export type TaskPriority = "none" | "low" | "medium" | "high" | "urgent";

export type BoardLabel = {
  id: string;
  orgId: string;
  projectId: string;
  name: string;
  color: string;
};

export type BoardTask = {
  id: string;
  orgId: string;
  projectId: string;
  taskListId: string;
  parentTaskId: string | null;
  number: number;
  title: string;
  description: string;
  priority: TaskPriority;
  position: number;
  assigneeUserIds: string[];
  createdByUserId: string | null;
  dueDate: string | null;
  startDate: string | null;
  endDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  labels: BoardLabel[];
  commentCount: number;
  loggedSeconds: number;
};

export type BoardList = {
  id: string;
  orgId: string;
  projectId: string;
  name: string;
  position: number;
  isDoneColumn: boolean;
  createdAt: string;
  updatedAt: string;
  tasks: BoardTask[];
};

export type BoardData = {
  lists: BoardList[];
  labels: BoardLabel[];
};

export type OrgMember = {
  orgId: string;
  userId: string;
  role: string;
  email: string;
  name: string;
};

export function getBoard(accessToken: string, orgId: string, projectId: string) {
  return apiRequest<BoardData>(`/api/v1/orgs/${orgId}/projects/${projectId}/board`, {
    accessToken,
    orgId,
  });
}

export function listLabels(accessToken: string, orgId: string, projectId: string) {
  return apiRequest<{ labels: BoardLabel[] }>(
    `/api/v1/orgs/${orgId}/projects/${projectId}/labels`,
    { accessToken, orgId },
  ).then((data) => data.labels);
}

export function createLabel(
  accessToken: string,
  orgId: string,
  projectId: string,
  body: { name: string; color?: string },
) {
  return apiRequest<BoardLabel>(`/api/v1/orgs/${orgId}/projects/${projectId}/labels`, {
    method: "POST",
    accessToken,
    orgId,
    body,
  });
}

export function deleteLabel(accessToken: string, orgId: string, projectId: string, labelId: string) {
  return apiRequest<BoardLabel & { removedFromTaskCount: number }>(
    `/api/v1/orgs/${orgId}/projects/${projectId}/labels/${labelId}`,
    {
      method: "DELETE",
      accessToken,
      orgId,
    },
  );
}

export type TaskListRecord = {
  id: string;
  orgId: string;
  projectId: string;
  name: string;
  position: number;
  isDoneColumn: boolean;
  createdAt: string;
  updatedAt: string;
};

export function createTaskList(
  accessToken: string,
  orgId: string,
  projectId: string,
  body: { name: string },
) {
  return apiRequest<TaskListRecord>(`/api/v1/orgs/${orgId}/projects/${projectId}/task-lists`, {
    method: "POST",
    accessToken,
    orgId,
    body,
  });
}

export function patchTaskList(
  accessToken: string,
  orgId: string,
  projectId: string,
  taskListId: string,
  body: { name: string },
) {
  return apiRequest<TaskListRecord>(
    `/api/v1/orgs/${orgId}/projects/${projectId}/task-lists/${taskListId}`,
    {
      method: "PATCH",
      accessToken,
      orgId,
      body,
    },
  );
}

export function deleteTaskList(
  accessToken: string,
  orgId: string,
  projectId: string,
  taskListId: string,
) {
  return apiRequest<{ deleted: boolean }>(
    `/api/v1/orgs/${orgId}/projects/${projectId}/task-lists/${taskListId}`,
    {
      method: "DELETE",
      accessToken,
      orgId,
    },
  );
}

export function reorderTaskLists(
  accessToken: string,
  orgId: string,
  projectId: string,
  body: { orderedIds: string[] },
) {
  return apiRequest<{ taskLists: TaskListRecord[] }>(
    `/api/v1/orgs/${orgId}/projects/${projectId}/task-lists/reorder`,
    {
      method: "POST",
      accessToken,
      orgId,
      body,
    },
  );
}

export function moveTask(
  accessToken: string,
  orgId: string,
  projectId: string,
  taskId: string,
  body: { taskListId: string; index: number },
) {
  return apiRequest<BoardTask>(`/api/v1/orgs/${orgId}/projects/${projectId}/tasks/${taskId}/move`, {
    method: "POST",
    accessToken,
    orgId,
    body,
  });
}

export function createTask(
  accessToken: string,
  orgId: string,
  projectId: string,
  body: { title: string; taskListId: string; parentTaskId?: string },
) {
  return apiRequest<BoardTask>(`/api/v1/orgs/${orgId}/projects/${projectId}/tasks`, {
    method: "POST",
    accessToken,
    orgId,
    body,
  });
}

export function deleteTask(accessToken: string, orgId: string, projectId: string, taskId: string) {
  return apiRequest<{ deleted: boolean }>(
    `/api/v1/orgs/${orgId}/projects/${projectId}/tasks/${taskId}`,
    {
      method: "DELETE",
      accessToken,
      orgId,
    },
  );
}

export function listOrgMembers(accessToken: string, orgId: string) {
  return apiRequest<{ members: OrgMember[] }>(`/api/v1/orgs/${orgId}/members`, {
    accessToken,
    orgId,
  }).then((data) => data.members);
}
