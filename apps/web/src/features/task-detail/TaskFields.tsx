import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { BoardLabel, BoardTask, OrgMember, TaskPriority } from "../board/api";
import { formatDueDate } from "../board/dates";
import { sanitizeDescriptionHtml } from "../../lib/html";
import { DescriptionEditor } from "./DescriptionEditor";

const PRIORITIES: TaskPriority[] = ["none", "low", "medium", "high", "urgent"];

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] border-b border-neutral-200 last:border-b-0">
      <div className="bg-neutral-50 px-2 py-2 text-caption font-medium text-neutral-500">{label}</div>
      <div className="px-2 py-1.5">{children}</div>
    </div>
  );
}

export function TaskFields({
  task,
  members,
  labels,
  timeZone,
  canWrite,
  pending,
  error,
  loggedTime,
  afterDescription,
  onPatch,
}: {
  task: BoardTask;
  members: OrgMember[];
  labels: BoardLabel[];
  timeZone: string;
  canWrite: boolean;
  pending: boolean;
  error?: string;
  loggedTime: string;
  afterDescription?: ReactNode;
  onPatch: (body: {
    title?: string;
    description?: string;
    assigneeUserIds?: string[];
    dueDate?: string | null;
    startDate?: string | null;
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

      {afterDescription}

      <div className="border border-neutral-200">
        <FieldRow label={t("datesLabel")}>
          <div className="flex flex-wrap gap-2">
            {canWrite ? (
              <>
                <label className="min-w-0 flex-1">
                  <span className="mb-1 block text-caption text-neutral-500">{t("startDateLabel")}</span>
                  <input
                    type="date"
                    value={task.startDate ?? ""}
                    disabled={pending}
                    onChange={(event) => {
                      const value = event.target.value;
                      void onPatch({ startDate: value === "" ? null : value });
                    }}
                    className="field w-full"
                  />
                </label>
                <label className="min-w-0 flex-1">
                  <span className="mb-1 block text-caption text-neutral-500">{t("dueDateLabel")}</span>
                  <input
                    type="date"
                    value={task.dueDate ?? ""}
                    disabled={pending}
                    onChange={(event) => {
                      const value = event.target.value;
                      void onPatch({ dueDate: value === "" ? null : value });
                    }}
                    className="field w-full"
                  />
                </label>
              </>
            ) : (
              <p className="text-body text-neutral-700">
                {t("datesValue", {
                  start: formatDueDate(task.startDate, timeZone) ?? t("noStartDate"),
                  due: formatDueDate(task.dueDate, timeZone) ?? t("noDueDate"),
                })}
              </p>
            )}
          </div>
        </FieldRow>

        <FieldRow label={t("labelsLabel")}>
          {labels.length === 0 ? (
            <p className="text-body text-neutral-500">{t("noLabels")}</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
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
            <p className="text-body text-neutral-500">{t("noLabels")}</p>
          ) : null}
        </FieldRow>

        <FieldRow label={t("assigneeLabel")}>
          {canWrite ? (
            <ul className="max-h-40 space-y-1 overflow-y-auto border border-neutral-200 bg-white px-2 py-1.5">
              {members.map((member) => {
                const checked = task.assigneeUserIds.includes(member.userId);
                return (
                  <li key={member.userId}>
                    <label className="flex cursor-pointer items-center gap-2 text-body text-neutral-800">
                      <input
                        type="checkbox"
                        className="accent-brand-600"
                        checked={checked}
                        disabled={pending}
                        onChange={() => {
                          const next = checked
                            ? task.assigneeUserIds.filter((id) => id !== member.userId)
                            : [...task.assigneeUserIds, member.userId];
                          void onPatch({ assigneeUserIds: next });
                        }}
                      />
                      <span>{member.name}</span>
                    </label>
                  </li>
                );
              })}
              {members.length === 0 ? (
                <li className="text-caption text-neutral-500">{t("unassigned")}</li>
              ) : null}
            </ul>
          ) : (
            <p className="text-body text-neutral-700">
              {task.assigneeUserIds.length === 0
                ? t("unassigned")
                : task.assigneeUserIds
                    .map((id) => members.find((m) => m.userId === id)?.name ?? id)
                    .join(", ")}
            </p>
          )}
        </FieldRow>

        <FieldRow label={t("timeTitle")}>
          <p className="text-body text-neutral-700">{loggedTime}</p>
        </FieldRow>

        <FieldRow label={t("priorityLabel")}>
          {canWrite ? (
            <select
              value={task.priority}
              disabled={pending}
              onChange={(event) => {
                void onPatch({ priority: event.target.value as TaskPriority });
              }}
              className="field w-full"
            >
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {tb(`priority.${priority}`)}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-body text-neutral-700">{tb(`priority.${task.priority}`)}</p>
          )}
        </FieldRow>
      </div>

      {error ? (
        <p className="text-caption text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
