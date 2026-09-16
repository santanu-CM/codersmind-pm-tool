import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BoardLabel, BoardTask, OrgMember, TaskPriority } from "../board/api";
import { formatDueDate } from "../board/dates";
import { sanitizeDescriptionHtml } from "../../lib/html";
import { DescriptionEditor } from "./DescriptionEditor";

const PRIORITIES: TaskPriority[] = ["none", "low", "medium", "high", "urgent"];

export function TaskFields({
  task,
  members,
  labels,
  timeZone,
  canWrite,
  pending,
  error,
  onPatch,
}: {
  task: BoardTask;
  members: OrgMember[];
  labels: BoardLabel[];
  timeZone: string;
  canWrite: boolean;
  pending: boolean;
  error?: string;
  onPatch: (body: {
    title?: string;
    description?: string;
    assigneeUserId?: string | null;
    dueDate?: string | null;
    priority?: TaskPriority;
    labelIds?: string[];
  }) => Promise<void>;
}) {
  const { t } = useTranslation("task");
  const { t: tb } = useTranslation("board");
  const [title, setTitle] = useState(task.title);

  useEffect(() => {
    setTitle(task.title);
  }, [task.id, task.title]);

  const saveTitle = () => {
    const next = title.trim();
    if (!canWrite || pending || !next || next === task.title) {
      setTitle(task.title);
      return;
    }
    void onPatch({ title: next }).catch(() => setTitle(task.title));
  };

  const selected = new Set(task.labels.map((label) => label.id));

  return (
    <div className="space-y-3">
      {canWrite ? (
        <input
          aria-label={t("titleLabel")}
          value={title}
          disabled={pending}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={saveTitle}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              (event.target as HTMLInputElement).blur();
            }
          }}
          className="w-full border-0 border-b border-transparent bg-transparent text-heading font-semibold text-neutral-900 outline-none focus:border-brand-500"
        />
      ) : (
        <h2 className="text-heading font-semibold text-neutral-900">{task.title}</h2>
      )}

      <div className="section-well">
        <span className="text-caption font-medium text-neutral-500">{t("descriptionLabel")}</span>
        {canWrite ? (
          <DescriptionEditor
            key={task.id}
            value={task.description}
            disabled={pending}
            placeholder={t("descriptionPlaceholder")}
            onSave={(html) => {
              if (pending || html === task.description) {
                return;
              }
              void onPatch({ description: html });
            }}
          />
        ) : task.description.trim() ? (
          <div
            className="rich-text mt-1 text-body text-neutral-700"
            dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(task.description) }}
          />
        ) : (
          <p className="mt-1 text-body text-neutral-500">{t("noDescription")}</p>
        )}
      </div>

      <div className="section-well space-y-3">
        <label className="block">
          <span className="text-caption font-medium text-neutral-500">{t("assigneeLabel")}</span>
          {canWrite ? (
            <select
              value={task.assigneeUserId ?? ""}
              disabled={pending}
              onChange={(event) => {
                const value = event.target.value;
                void onPatch({ assigneeUserId: value === "" ? null : value });
              }}
              className="field mt-1 w-full"
            >
              <option value="">{t("unassigned")}</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="mt-1 text-body text-neutral-700">
              {members.find((member) => member.userId === task.assigneeUserId)?.name ?? t("unassigned")}
            </p>
          )}
        </label>

        <label className="block">
          <span className="text-caption font-medium text-neutral-500">{t("dueDateLabel")}</span>
          {canWrite ? (
            <input
              type="date"
              value={task.dueDate ?? ""}
              disabled={pending}
              onChange={(event) => {
                const value = event.target.value;
                void onPatch({ dueDate: value === "" ? null : value });
              }}
              className="field mt-1 w-full"
            />
          ) : (
            <p className="mt-1 text-body text-neutral-700">
              {formatDueDate(task.dueDate, timeZone) ?? t("noDueDate")}
            </p>
          )}
        </label>

        <label className="block">
          <span className="text-caption font-medium text-neutral-500">{t("priorityLabel")}</span>
          {canWrite ? (
            <select
              value={task.priority}
              disabled={pending}
              onChange={(event) => {
                void onPatch({ priority: event.target.value as TaskPriority });
              }}
              className="field mt-1 w-full"
            >
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {tb(`priority.${priority}`)}
                </option>
              ))}
            </select>
          ) : (
            <p className="mt-1 text-body text-neutral-700">{tb(`priority.${task.priority}`)}</p>
          )}
        </label>
      </div>

      <div className="section-well">
        <p className="text-caption font-medium text-neutral-500">{t("labelsLabel")}</p>
        {labels.length === 0 ? (
          <p className="mt-1 text-body text-neutral-500">{t("noLabels")}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {labels.map((label) => {
              const on = selected.has(label.id);
              if (!canWrite && !on) {
                return null;
              }
              return (
                <li key={label.id}>
                  {canWrite ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        const next = on
                          ? task.labels.filter((row) => row.id !== label.id).map((row) => row.id)
                          : [...task.labels.map((row) => row.id), label.id];
                        void onPatch({ labelIds: next });
                      }}
                      className={`rounded-sm px-1.5 py-0.5 text-caption ${
                        on ? "text-neutral-900" : "text-neutral-500"
                      }`}
                      style={{
                        backgroundColor: on ? `${label.color}22` : "transparent",
                        borderLeft: `3px solid ${label.color}`,
                      }}
                    >
                      {label.name}
                    </button>
                  ) : (
                    <span
                      className="rounded-sm px-1.5 py-0.5 text-caption text-neutral-700"
                      style={{ backgroundColor: `${label.color}22`, borderLeft: `3px solid ${label.color}` }}
                    >
                      {label.name}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!canWrite && task.labels.length === 0 ? (
          <p className="mt-1 text-body text-neutral-500">{t("noLabels")}</p>
        ) : null}
      </div>

      {error ? (
        <p className="text-caption text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
