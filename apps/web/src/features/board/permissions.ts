export function canCreateTasks(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager" || role === "member" || role === "client";
}

export function canWriteTasks(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager" || role === "member";
}

export function canMutateTask(
  role: string | undefined | null,
  userId: string | undefined | null,
  createdByUserId: string | null | undefined,
): boolean {
  if (canWriteTasks(role)) {
    return true;
  }
  return role === "client" && Boolean(userId) && userId === createdByUserId;
}
