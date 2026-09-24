import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { ApiError } from "../../lib/api";
import {
  createTask,
  createStage,
  deleteTask,
  deleteStage,
  getBoard,
  listOrgMembers,
  moveTask,
  patchStage,
  reorderStages,
  type BoardData,
  type BoardTask,
} from "./api";
import { applyTaskMove, mergeMovedTask, type ComputedMove } from "./order";

export function boardQueryKey(
  orgId: string,
  projectId: string,
  taskListFilter: string | null = null,
) {
  return ["board", orgId, projectId, taskListFilter ?? "all"] as const;
}

export function boardQueryPrefix(orgId: string, projectId: string) {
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

export function listManageErrorMessage(
  t: TFunction<"board">,
  tc: TFunction<"common">,
  error: unknown,
  fallbackKey:
    | "listCreateFailed"
    | "listRenameFailed"
    | "listDeleteFailed"
    | "listReorderFailed"
    | "taskListCreateFailed"
    | "taskListRenameFailed"
    | "taskListDeleteFailed"
    | "taskListReorderFailed",
): string {
  if (error instanceof ApiError) {
    if (error.code === "AUTH_FORBIDDEN") {
      return tc("errors.AUTH_FORBIDDEN");
    }
    return tc(`errors.${error.code}`, { defaultValue: t(`errors.${fallbackKey}`) });
  }
  return t(`errors.${fallbackKey}`);
}

function invalidateBoard(
  queryClient: ReturnType<typeof useQueryClient>,
  orgId: string | null,
  projectId: string | null,
) {
  if (orgId && projectId) {
    void queryClient.invalidateQueries({ queryKey: boardQueryPrefix(orgId, projectId) });
    void queryClient.invalidateQueries({ queryKey: ["project-tasks", orgId, projectId] });
  }
}

export function useBoard(
  accessToken: string | null,
  orgId: string | null,
  projectId: string | null,
  taskListFilter: string | null = null,
) {
  const queryClient = useQueryClient();
  const enabled = Boolean(accessToken && orgId && projectId);
  const filterKey = taskListFilter && taskListFilter !== "all" ? taskListFilter : null;

  const boardQuery = useQuery({
    queryKey: orgId && projectId ? boardQueryKey(orgId, projectId, filterKey) : ["board", "idle"],
    queryFn: () => getBoard(accessToken!, orgId!, projectId!, filterKey),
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
        stageId: move.stageId,
        index: move.index,
      }),
    onMutate: (move) => {
      const key = boardQueryKey(orgId!, projectId!, filterKey);
      const snapshot = queryClient.getQueryData<BoardData>(key);
      if (snapshot) {
        queryClient.setQueryData(key, applyTaskMove(snapshot, move));
      }
      void queryClient.cancelQueries({ queryKey: key });
      return { snapshot };
    },
    onError: (_error, _move, context) => {
      if (context?.snapshot && orgId && projectId) {
        queryClient.setQueryData(boardQueryKey(orgId, projectId, filterKey), context.snapshot);
      }
    },
    onSuccess: (moved: BoardTask) => {
      const key = boardQueryKey(orgId!, projectId!, filterKey);
      queryClient.setQueryData<BoardData>(key, (current) =>
        current ? mergeMovedTask(current, moved) : current,
      );
    },
  });

  const createMutation = useMutation({
    mutationFn: (input: { title: string; stageId: string; taskListId: string }) =>
      createTask(accessToken!, orgId!, projectId!, input),
    onSuccess: () => {
      invalidateBoard(queryClient, orgId, projectId);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (taskId: string) => deleteTask(accessToken!, orgId!, projectId!, taskId),
    onSuccess: () => {
      invalidateBoard(queryClient, orgId, projectId);
    },
  });

  const createListMutation = useMutation({
    mutationFn: (input: { name: string; isDoneColumn?: boolean }) =>
      createStage(accessToken!, orgId!, projectId!, input),
    onSuccess: () => {
      invalidateBoard(queryClient, orgId, projectId);
    },
  });

  const renameListMutation = useMutation({
    mutationFn: (input: { stageId: string; name: string; isDoneColumn: boolean }) =>
      patchStage(accessToken!, orgId!, projectId!, input.stageId, {
        name: input.name,
        isDoneColumn: input.isDoneColumn,
      }),
    onSuccess: () => {
      invalidateBoard(queryClient, orgId, projectId);
    },
  });

  const deleteListMutation = useMutation({
    mutationFn: (stageId: string) => deleteStage(accessToken!, orgId!, projectId!, stageId),
    onSuccess: () => {
      invalidateBoard(queryClient, orgId, projectId);
    },
  });

  const reorderListsMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      reorderStages(accessToken!, orgId!, projectId!, { orderedIds }),
    onMutate: (orderedIds) => {
      const key = boardQueryKey(orgId!, projectId!, filterKey);
      const snapshot = queryClient.getQueryData<BoardData>(key);
      if (snapshot) {
        const byId = new Map(snapshot.lists.map((list) => [list.id, list]));
        const lists = orderedIds
          .map((id) => byId.get(id))
          .filter((list): list is BoardData["lists"][number] => Boolean(list));
        if (lists.length === snapshot.lists.length) {
          queryClient.setQueryData(key, { ...snapshot, lists });
        }
      }
      void queryClient.cancelQueries({ queryKey: key });
      return { snapshot };
    },
    onError: (_error, _ids, context) => {
      if (context?.snapshot && orgId && projectId) {
        queryClient.setQueryData(boardQueryKey(orgId, projectId, filterKey), context.snapshot);
      }
    },
    onSuccess: () => {
      invalidateBoard(queryClient, orgId, projectId);
    },
  });

  return {
    boardQuery,
    membersQuery,
    moveMutation,
    createMutation,
    deleteMutation,
    createListMutation,
    renameListMutation,
    deleteListMutation,
    reorderListsMutation,
  };
}
