/** Org admin/manager may create projects — matches backend requireOrgRoles. */
export function canCreateProjects(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager";
}

/** Task-list containers: create/rename/reorder/delete — admin|manager only. */
export function canManageTaskLists(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager";
}
