import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Calendar, Clock, MessageCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatDuration } from "../task-detail/files";
import type { BoardTask, OrgMember } from "./api";
import { formatDueDate } from "./dates";
import { initials } from "./order";
import { TaskActionsMenu } from "./TaskActionsMenu";

const priorityClass: Record<BoardTask["priority"], string> = {
  none: "bg-neutral-200",
  low: "bg-info",
  medium: "bg-warning",
  high: "bg-warning",
  urgent: "bg-danger",
};

function dateLabel(
  task: BoardTask,
  timeZone: string,
  t: (key: string, opts?: Record<string, string>) => string,
): string | null {
  const start = formatDueDate(task.startDate, timeZone);
  const due = formatDueDate(task.dueDate, timeZone);
  if (start && due) {
    return t("dateRange", { start, due });
  }
  if (start) {
    return t("startDate", { date: start });
  }
  if (due) {
    return t("dueDate", { date: due });
  }
  return null;
}

export function TaskCardFace({
  task,
  assignee,
  timeZone,
  parentTitle,
  role,
  userId,
  overlay,
  onOpen,
  onDelete,
}: {
  task: BoardTask;
  assignee: OrgMember | undefined;
  timeZone: string;
  parentTitle?: string;
  role?: string;
  userId?: string;
  overlay?: boolean;
  onOpen?: (taskId: string) => void;
  onDelete?: (task: BoardTask) => void;
}) {
  const { t } = useTranslation("board");
  const dates = dateLabel(task, timeZone, t);
  const logged = task.loggedSeconds > 0 ? formatDuration(task.loggedSeconds) : null;
  const comments = task.commentCount > 0 ? task.commentCount : null;

  return (
    <article
      className={`border bg-white px-3 py-2.5 ${
        overlay ? "w-72 border-brand-400" : "border-neutral-200"
      }`}
    >
      <div className="flex items-start gap-2">
        {task.priority !== "none" ? (
          <span
            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${priorityClass[task.priority]}`}
            title={t(`priority.${task.priority}`)}
            aria-label={t(`priority.${task.priority}`)}
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <p className="pt-0.5 text-caption text-neutral-500">{t("taskNumber", { number: task.number })}</p>
            {!overlay && onOpen && onDelete ? (
              <TaskActionsMenu
                className="ml-auto shrink-0"
                role={role}
                userId={userId}
                createdByUserId={task.createdByUserId}
                onView={() => onOpen(task.id)}
                onEdit={() => onOpen(task.id)}
                onDelete={() => onDelete(task)}
              />
            ) : null}
          </div>
          <h3 className="mt-0.5 text-body font-medium text-neutral-900">{task.title}</h3>
          {parentTitle ? (
            <p className="mt-1 truncate text-caption text-neutral-500" title={parentTitle}>
              {t("subtaskOf", { title: parentTitle })}
            </p>
          ) : null}
        </div>
      </div>
      {task.labels.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1">
          {task.labels.map((label) => (
            <li
              key={label.id}
              className="rounded-sm px-1.5 py-0.5 text-caption text-neutral-700"
              style={{ backgroundColor: `${label.color}22`, borderLeft: `3px solid ${label.color}` }}
            >
              {label.name}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-neutral-50 text-caption font-medium text-neutral-700"
          title={assignee?.name ?? t("unassigned")}
        >
          {assignee ? initials(assignee.name) : "—"}
        </span>
        {dates ? (
          <span className="inline-flex items-center gap-1 text-caption text-neutral-500">
            <Calendar size={12} strokeWidth={2} aria-hidden />
            {dates}
          </span>
        ) : null}
        {logged ? (
          <span className="inline-flex items-center gap-1 text-caption text-neutral-500">
            <Clock size={12} strokeWidth={2} aria-hidden />
            {t("loggedTime", { duration: logged })}
          </span>
        ) : null}
        {comments !== null ? (
          <span className="inline-flex items-center gap-1 text-caption text-neutral-500">
            <MessageCircle size={12} strokeWidth={2} aria-hidden />
            {t("commentCount", { count: String(comments) })}
          </span>
        ) : null}
      </div>
    </article>
  );
}

export function TaskCard({
  task,
  assignee,
  timeZone,
  parentTitle,
  role,
  userId,
  sortable,
  onOpen,
  onDelete,
}: {
  task: BoardTask;
  assignee: OrgMember | undefined;
  timeZone: string;
  parentTitle?: string;
  role: string | undefined;
  userId: string | undefined;
  sortable: boolean;
  onOpen: (taskId: string) => void;
  onDelete: (task: BoardTask) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({
    id: task.id,
    disabled: !sortable,
    animateLayoutChanges: () => false,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: undefined,
        opacity: isDragging ? 0.4 : 1,
      }}
      className={sortable ? "cursor-grab touch-none active:cursor-grabbing" : "cursor-pointer"}
      {...(sortable ? { ...attributes, ...listeners } : {})}
      onClick={() => onOpen(task.id)}
    >
      <TaskCardFace
        task={task}
        assignee={assignee}
        timeZone={timeZone}
        parentTitle={parentTitle}
        role={role}
        userId={userId}
        onOpen={onOpen}
        onDelete={onDelete}
      />
    </div>
  );
}
