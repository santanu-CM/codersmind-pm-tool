import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTranslation } from "react-i18next";
import type { BoardTask, OrgMember } from "./api";
import { formatDueDate } from "./dates";
import { initials } from "./order";

const priorityClass: Record<BoardTask["priority"], string> = {
  none: "bg-neutral-200",
  low: "bg-info",
  medium: "bg-warning",
  high: "bg-warning",
  urgent: "bg-danger",
};

export function TaskCardFace({
  task,
  assignee,
  timeZone,
  overlay,
}: {
  task: BoardTask;
  assignee: OrgMember | undefined;
  timeZone: string;
  overlay?: boolean;
}) {
  const { t } = useTranslation("board");
  const due = formatDueDate(task.dueDate, timeZone);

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
        <h3 className="min-w-0 flex-1 text-body font-medium text-neutral-900">{task.title}</h3>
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
      <div className="mt-2 flex items-center justify-between gap-2">
        <span
          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-neutral-50 text-caption font-medium text-neutral-700"
          title={assignee?.name ?? t("unassigned")}
        >
          {assignee ? initials(assignee.name) : "—"}
        </span>
        {due ? <span className="text-caption text-neutral-500">{t("dueDate", { date: due })}</span> : null}
      </div>
    </article>
  );
}

export function TaskCard({
  task,
  assignee,
  timeZone,
  sortable,
  onOpen,
}: {
  task: BoardTask;
  assignee: OrgMember | undefined;
  timeZone: string;
  sortable: boolean;
  onOpen: (taskId: string) => void;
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
      <TaskCardFace task={task} assignee={assignee} timeZone={timeZone} />
    </div>
  );
}
