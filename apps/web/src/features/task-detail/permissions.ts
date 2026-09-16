import { canWriteTasks, canMutateTask } from "../board/permissions";

export { canWriteTasks, canMutateTask };

export function canWriteComments(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager" || role === "member" || role === "client";
}

export function canModerateComments(role: string | undefined | null): boolean {
  return role === "admin" || role === "manager";
}

export function canMutateComment(
  role: string | undefined | null,
  userId: string | undefined | null,
  authorId: string,
): boolean {
  return userId === authorId || canModerateComments(role);
}

export function canWriteAttachments(role: string | undefined | null): boolean {
  return canWriteTasks(role);
}

export function canWriteTime(role: string | undefined | null): boolean {
  return canWriteTasks(role);
}
