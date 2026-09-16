import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../lib/api";
import { createTask, type BoardData, type BoardTask, type OrgMember, type TaskPriority } from "../board/api";
import { boardQueryKey } from "../board/useBoard";
import { mergeMovedTask } from "../board/order";
import { useDismiss } from "../shell/useDismiss";
import {
  completeUpload,
  createComment,
  createManualEntry,
  deleteComment,
  downloadAttachment,
  getOrgTimer,
  getTask,
  initiateUpload,
  listAttachments,
  listComments,
  listTimeEntries,
  patchComment,
  patchTask,
  putPresignedFile,
  startTimer,
  stopTimer,
  type TaskAttachment,
} from "./api";
import { AttachmentsSection } from "./AttachmentsSection";
import { CommentsSection } from "./CommentsSection";
import { MAX_ATTACHMENT_BYTES, declaredContentType } from "./files";
import {
  canMutateTask,
  canWriteAttachments,
  canWriteComments,
  canWriteTime,
} from "./permissions";
import { SubtaskList } from "./SubtaskList";
import { TaskFields } from "./TaskFields";
import { TimeSection, useElapsedSeconds } from "./TimeSection";

function commentsKey(orgId: string, projectId: string, taskId: string) {
  return ["comments", orgId, projectId, taskId] as const;
}
function attachmentsKey(orgId: string, projectId: string, taskId: string) {
  return ["attachments", orgId, projectId, taskId] as const;
}
function timeEntriesKey(orgId: string, projectId: string, taskId: string) {
  return ["time-entries", orgId, projectId, taskId] as const;
}
function timerKey(orgId: string) {
  return ["org-timer", orgId] as const;
}

function findTaskOnBoard(board: BoardData | undefined, taskId: string): BoardTask | undefined {
  if (!board) {
    return undefined;
  }
  for (const list of board.lists) {
    const task = list.tasks.find((row) => row.id === taskId);
    if (task) {
      return task;
    }
  }
  return undefined;
}

export function TaskDetailPanel({
  accessToken,
  orgId,
  projectId,
  taskId,
  role,
  userId,
  timeZone,
  members,
  board,
  onClose,
  onOpenTask,
}: {
  accessToken: string;
  orgId: string;
  projectId: string;
  taskId: string;
  role: string | undefined;
  userId: string;
  timeZone: string;
  members: OrgMember[];
  board: BoardData | undefined;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const { t } = useTranslation("task");
  const { t: tc } = useTranslation("common");
  const panelRef = useRef<HTMLElement | null>(null);
  const queryClient = useQueryClient();
  useDismiss(true, onClose, panelRef);

  const cached = findTaskOnBoard(board, taskId);
  const taskQuery = useQuery({
    queryKey: ["task", orgId, projectId, taskId],
    queryFn: () => getTask(accessToken, orgId, projectId, taskId),
    enabled: Boolean(accessToken && orgId && projectId && taskId),
  });
  const task = taskQuery.data ?? cached;

  const commentsQuery = useQuery({
    queryKey: commentsKey(orgId, projectId, taskId),
    queryFn: () => listComments(accessToken, orgId, projectId, taskId),
    enabled: Boolean(task),
  });
  const attachmentsQuery = useQuery({
    queryKey: attachmentsKey(orgId, projectId, taskId),
    queryFn: () => listAttachments(accessToken, orgId, projectId, taskId),
    enabled: Boolean(task),
  });
  const timeQuery = useQuery({
    queryKey: timeEntriesKey(orgId, projectId, taskId),
    queryFn: () => listTimeEntries(accessToken, orgId, projectId, taskId),
    enabled: Boolean(task),
  });
  const timerQuery = useQuery({
    queryKey: timerKey(orgId),
    queryFn: () => getOrgTimer(accessToken, orgId),
    enabled: Boolean(accessToken && orgId),
  });

  const timer = timerQuery.data?.timer ?? null;
  const runningOnThis = Boolean(timer && timer.taskId === taskId && timer.endedAt === null);
  const runningElsewhere = Boolean(timer && timer.taskId !== taskId && timer.endedAt === null);
  const elsewhereCached = runningElsewhere && timer ? findTaskOnBoard(board, timer.taskId) : undefined;
  const elsewhereQuery = useQuery({
    queryKey: ["task", orgId, timer?.projectId, timer?.taskId],
    queryFn: () => getTask(accessToken, orgId, timer!.projectId, timer!.taskId),
    enabled: Boolean(runningElsewhere && timer && !elsewhereCached),
  });
  const elsewhereTitle = elsewhereCached?.title ?? elsewhereQuery.data?.title ?? null;

  const elapsed = useElapsedSeconds(runningOnThis ? timer?.startedAt ?? null : null, runningOnThis);

  const writeTasks = canMutateTask(role, userId, task?.createdByUserId);
  const writeComments = canWriteComments(role);
  const writeAttachments = canWriteAttachments(role);
  const writeTime = canWriteTime(role);

  const mergeBoard = (updated: BoardTask) => {
    queryClient.setQueryData<BoardData>(boardQueryKey(orgId, projectId), (current) =>
      current ? mergeMovedTask(current, updated) : current,
    );
    queryClient.setQueryData(["task", orgId, projectId, updated.id], updated);
  };

  const patchMutation = useMutation({
    mutationFn: (body: {
      title?: string;
      description?: string;
      assigneeUserId?: string | null;
      dueDate?: string | null;
      priority?: TaskPriority;
      labelIds?: string[];
    }) => patchTask(accessToken, orgId, projectId, taskId, body),
    onSuccess: mergeBoard,
  });

  const subtaskMutation = useMutation({
    mutationFn: (title: string) =>
      createTask(accessToken, orgId, projectId, {
        title,
        taskListId: task!.taskListId,
        parentTaskId: taskId,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardQueryKey(orgId, projectId) });
    },
  });

  const commentCreate = useMutation({
    mutationFn: (input: { body: string; attachmentIds?: string[] }) =>
      createComment(accessToken, orgId, projectId, taskId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: commentsKey(orgId, projectId, taskId) });
      void queryClient.invalidateQueries({ queryKey: attachmentsKey(orgId, projectId, taskId) });
    },
  });
  const commentPatch = useMutation({
    mutationFn: (input: { commentId: string; body: string }) =>
      patchComment(accessToken, orgId, projectId, taskId, input.commentId, input.body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: commentsKey(orgId, projectId, taskId) });
    },
  });
  const commentDelete = useMutation({
    mutationFn: (commentId: string) => deleteComment(accessToken, orgId, projectId, taskId, commentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: commentsKey(orgId, projectId, taskId) });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const contentType = declaredContentType(file);
      if (!contentType) {
        throw new ApiError("ATTACHMENT_INVALID_TYPE", 400);
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        throw new ApiError("ATTACHMENT_TOO_LARGE", 400);
      }
      const started = await initiateUpload(accessToken, orgId, projectId, taskId, {
        filename: file.name,
        contentType,
        byteSize: file.size,
      });
      await putPresignedFile(started.uploadUrl, file, started.requiredHeaders);
      return completeUpload(accessToken, orgId, projectId, taskId, {
        attachmentId: started.attachmentId,
        filename: file.name,
        contentType,
        byteSize: file.size,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: attachmentsKey(orgId, projectId, taskId) });
    },
  });

  const downloadMutation = useMutation({
    mutationFn: async (attachment: TaskAttachment) => {
      const data = await downloadAttachment(accessToken, orgId, projectId, taskId, attachment.id);
      window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
    },
  });

  const startMutation = useMutation({
    mutationFn: () => startTimer(accessToken, orgId, projectId, taskId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: timerKey(orgId) });
      void queryClient.invalidateQueries({ queryKey: timeEntriesKey(orgId, projectId, taskId) });
    },
  });
  const stopMutation = useMutation({
    mutationFn: () => stopTimer(accessToken, orgId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: timerKey(orgId) });
      void queryClient.invalidateQueries({ queryKey: timeEntriesKey(orgId, projectId, taskId) });
    },
  });
  const manualMutation = useMutation({
    mutationFn: (input: { startedAt: string; endedAt: string; billable: boolean }) =>
      createManualEntry(accessToken, orgId, projectId, taskId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: timeEntriesKey(orgId, projectId, taskId) });
    },
  });

  const subtasks = useMemo(
    () => (board ? board.lists.flatMap((list) => list.tasks).filter((row) => row.parentTaskId === taskId) : []),
    [board, taskId],
  );

  const sectionError = (error: unknown, fallback: string) => {
    if (error instanceof ApiError && error.code === "TIME_TIMER_ALREADY_RUNNING") {
      return elsewhereTitle
        ? t("timerRunningElsewhere", { title: elsewhereTitle })
        : t("timerRunningElsewhereUnknown");
    }
    if (error instanceof ApiError) {
      return tc(`errors.${error.code}`, { defaultValue: fallback });
    }
    return fallback;
  };

  const missing = taskQuery.isError && !cached && !task;

  return (
    <div className="fixed inset-0 z-40">
      <button type="button" className="absolute inset-0 bg-neutral-900/20" aria-label={t("close")} onClick={onClose} />
      <aside
        ref={panelRef}
        className="absolute inset-y-0 right-0 flex w-full max-w-[40rem] flex-col border-l border-neutral-200 bg-white"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-detail-title"
      >
        <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 id="task-detail-title" className="text-label font-medium text-neutral-500">
            {task ? `#${task.number}` : t("loading")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-caption font-medium text-neutral-700 hover:text-neutral-900"
          >
            {t("close")}
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {missing ? (
            <div>
              <h3 className="text-heading font-semibold text-neutral-900">{t("notFoundTitle")}</h3>
              <p className="mt-2 text-body text-neutral-700">{t("notFoundBody")}</p>
            </div>
          ) : !task ? (
            <p className="text-body text-neutral-700">{t("loading")}</p>
          ) : (
            <>
              <TaskFields
                task={task}
                members={members}
                labels={board?.labels ?? task.labels}
                timeZone={timeZone}
                canWrite={writeTasks}
                pending={patchMutation.isPending}
                error={patchMutation.isError ? sectionError(patchMutation.error, t("errors.saveFailed")) : undefined}
                onPatch={async (body) => {
                  await patchMutation.mutateAsync(body);
                }}
              />
              <SubtaskList
                subtasks={subtasks}
                canWrite={writeTasks}
                nestedBlocked={Boolean(task.parentTaskId)}
                pending={subtaskMutation.isPending}
                error={
                  subtaskMutation.isError ? sectionError(subtaskMutation.error, t("errors.saveFailed")) : undefined
                }
                onOpen={onOpenTask}
                onCreate={async (title) => {
                  await subtaskMutation.mutateAsync(title);
                }}
              />
              <CommentsSection
                comments={commentsQuery.data ?? []}
                members={members}
                userId={userId}
                role={role}
                timeZone={timeZone}
                canWrite={writeComments}
                pending={
                  commentCreate.isPending ||
                  commentPatch.isPending ||
                  commentDelete.isPending ||
                  uploadMutation.isPending
                }
                error={
                  commentCreate.isError || commentPatch.isError || commentDelete.isError
                    ? sectionError(
                        commentCreate.error ?? commentPatch.error ?? commentDelete.error,
                        t("errors.commentFailed"),
                      )
                    : commentsQuery.isError
                      ? sectionError(commentsQuery.error, t("errors.commentFailed"))
                      : undefined
                }
                onCreate={async (body, attachmentIds) => {
                  await commentCreate.mutateAsync({ body, attachmentIds });
                }}
                onPatch={async (commentId, body) => {
                  await commentPatch.mutateAsync({ commentId, body });
                }}
                onDelete={async (commentId) => {
                  await commentDelete.mutateAsync(commentId);
                }}
                onUploadFile={async (file) => uploadMutation.mutateAsync(file)}
                onPreviewUrl={async (attachment) => {
                  const data = await downloadAttachment(accessToken, orgId, projectId, taskId, attachment.id);
                  return data.downloadUrl;
                }}
                onOpenAttachment={async (attachment) => {
                  await downloadMutation.mutateAsync(attachment);
                }}
              />
              <AttachmentsSection
                attachments={attachmentsQuery.data ?? []}
                canWrite={writeAttachments}
                pending={uploadMutation.isPending}
                error={
                  uploadMutation.isError
                    ? sectionError(uploadMutation.error, t("errors.uploadFailed"))
                    : downloadMutation.isError
                      ? sectionError(downloadMutation.error, t("errors.downloadFailed"))
                      : attachmentsQuery.isError
                        ? sectionError(attachmentsQuery.error, t("errors.downloadFailed"))
                        : undefined
                }
                onUpload={async (file) => {
                  await uploadMutation.mutateAsync(file);
                }}
                onDownload={async (attachment) => {
                  await downloadMutation.mutateAsync(attachment);
                }}
              />
              <TimeSection
                entries={timeQuery.data ?? []}
                members={members}
                timeZone={timeZone}
                canWrite={writeTime}
                runningOnThis={runningOnThis}
                runningElsewhereTitle={runningElsewhere ? (elsewhereTitle ?? "") : null}
                elapsedSeconds={elapsed}
                pending={startMutation.isPending || stopMutation.isPending || manualMutation.isPending}
                error={
                  startMutation.isError
                    ? sectionError(startMutation.error, t("errors.timerFailed"))
                    : stopMutation.isError
                      ? sectionError(stopMutation.error, t("errors.timerFailed"))
                      : manualMutation.isError
                        ? sectionError(manualMutation.error, t("errors.manualFailed"))
                        : timeQuery.isError
                          ? sectionError(timeQuery.error, t("errors.timerFailed"))
                          : undefined
                }
                onStart={async () => {
                  await startMutation.mutateAsync();
                }}
                onStop={async () => {
                  await stopMutation.mutateAsync();
                }}
                onStopOther={async () => {
                  await stopMutation.mutateAsync();
                }}
                onManual={async (startedAt, endedAt, billable) => {
                  await manualMutation.mutateAsync({ startedAt, endedAt, billable });
                }}
              />
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
