export function canCreateTasks(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager" || role === "member" || role === "client";
}

export function canWriteTasks(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager" || role === "member";
}
