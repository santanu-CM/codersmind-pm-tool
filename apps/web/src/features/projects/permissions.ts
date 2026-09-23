/** Org admin/manager may create projects — matches backend requireOrgRoles. */
export function canCreateProjects(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager";
}
