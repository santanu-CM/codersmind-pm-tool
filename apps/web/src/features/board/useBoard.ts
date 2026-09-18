import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { ApiError } from "../../lib/api";
import {
  createTask,
  deleteTask,
  getBoard,
  listOrgMembers,
  moveTask,
  type BoardData,
  type BoardTask,
} from "./api";
import { applyTaskMove, mergeMovedTask, type ComputedMove } from "./order";

export function boardQueryKey(orgId: string, projectId: string) {
  return ["board", orgId, projectId] as const;
}

export function moveErrorMessage(
  t: TFunction<"board">,
  tc: TFunction<"common">,
  error: unknown,
): string {
  if (error instanceof ApiError) {
    if (error.code === "AUTH_FORBIDDEN") {
      return t("errors.moveForbidden");
    }
    return tc(`errors.${error.code}`, { defaultValue: t("errors.moveFailed") });
  }
  return t("errors.moveFailed");
}

export function createErrorMessage(
  t: TFunction<"board">,
  tc: TFunction<"common">,
  error: unknown,
): string {
  if (error instanceof ApiError) {
    if (error.code === "AUTH_FORBIDDEN") {
      return tc("errors.AUTH_FORBIDDEN");
    }
    return tc(`errors.${error.code}`, { defaultValue: t("errors.createFailed") });
  }
  return t("errors.createFailed");
}

export function deleteErrorMessage(
  t: TFunction<"board">,
  tc: TFunction<"common">,
  error: unknown,
): string {
  if (error instanceof ApiError) {
    if (error.code === "AUTH_FORBIDDEN") {
      return t("errors.deleteForbidden");
    }
    return tc(`errors.${error.code}`, { defaultValue: t("errors.deleteFailed") });
  }
  return t("errors.deleteFailed");
}

export function useBoard(accessToken: string | null, orgId: string | null, projectId: string | null) {
  const queryClient = useQueryClient();
  const enabled = Boolean(accessToken && orgId && projectId);

  const boardQuery = useQuery({
    queryKey: orgId && projectId ? boardQueryKey(orgId, projectId) : ["board", "idle"],
    queryFn: () => getBoard(accessToken!, orgId!, projectId!),
    enabled,
  });

  const membersQuery = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => listOrgMembers(accessToken!, orgId!),
    enabled: Boolean(accessToken && orgId),
  });

  const moveMutation = useMutation({
    mutationFn: (move: ComputedMove) =>
      moveTask(accessToken!, orgId!, projectId!, move.taskId, {
        taskListId: move.taskListId,
        index: move.index,
      }),
    onMutate: (move) => {
      const key = boardQueryKey(orgId!, projectId!);
      const snapshot = queryClient.getQueryData<BoardData>(key);
      if (snapshot) {
        queryClient.setQueryData(key, applyTaskMove(snapshot, move));
      }
      void queryClient.cancelQueries({ queryKey: key });
      return { snapshot };
    },
    onError: (_error, _move, context) => {
      if (context?.snapshot && orgId && projectId) {
        queryClient.setQueryData(boardQueryKey(orgId, projectId), context.snapshot);
      }
    },
    onSuccess: (moved: BoardTask) => {
      const key = boardQueryKey(orgId!, projectId!);
      queryClient.setQueryData<BoardData>(key, (current) =>
        current ? mergeMovedTask(current, moved) : current,
      );
    },
  });

  const createMutation = useMutation({
    mutationFn: (input: { title: string; taskListId: string }) =>
      createTask(accessToken!, orgId!, projectId!, input),
    onSuccess: () => {
      if (orgId && projectId) {
        void queryClient.invalidateQueries({ queryKey: boardQueryKey(orgId, projectId) });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (taskId: string) => deleteTask(accessToken!, orgId!, projectId!, taskId),
    onSuccess: () => {
      if (orgId && projectId) {
        void queryClient.invalidateQueries({ queryKey: boardQueryKey(orgId, projectId) });
      }
    },
  });

  return { boardQuery, membersQuery, moveMutation, createMutation, deleteMutation };
}
