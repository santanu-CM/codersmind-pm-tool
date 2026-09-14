export function canWriteTasks(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager" || role === "member";
}
