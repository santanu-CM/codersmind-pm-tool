import { apiRequest } from "../../lib/api";

export type NotificationPayload = {
  taskId: string;
  projectId: string;
  title: string;
  projectName: string;
  kind?: "due_tomorrow" | "due_today" | "overdue";
  dueDate?: string;
};

export type AppNotification = {
  id: string;
  orgId: string;
  userId: string;
  type: "task_assigned" | "comment_added" | "due_date" | "mention";
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function listNotifications(accessToken: string, orgId: string, limit = 50) {
  return apiRequest<{ notifications: AppNotification[] }>(
    `/api/v1/orgs/${orgId}/notifications?limit=${limit}`,
    { accessToken, orgId },
  );
}

export function unreadNotificationCount(accessToken: string, orgId: string) {
  return apiRequest<{ count: number }>(`/api/v1/orgs/${orgId}/notifications/unread-count`, {
    accessToken,
    orgId,
  });
}

export function markNotificationRead(accessToken: string, orgId: string, notificationId: string) {
  return apiRequest<AppNotification>(`/api/v1/orgs/${orgId}/notifications/${notificationId}/read`, {
    method: "POST",
    accessToken,
    orgId,
  });
}

export function markAllNotificationsRead(accessToken: string, orgId: string) {
  return apiRequest<{ updated: number }>(`/api/v1/orgs/${orgId}/notifications/read-all`, {
    method: "POST",
    accessToken,
    orgId,
  });
}

export function requestRealtimeTicket(accessToken: string, orgId: string) {
  return apiRequest<{ ticket: string; expiresAt: string; orgId: string }>("/api/v1/realtime/ticket", {
    method: "POST",
    accessToken,
    orgId,
  });
}
