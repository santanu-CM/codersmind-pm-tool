import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BoardTask } from "../board/api";

export function SubtaskList({
  subtasks,
  canWrite,
  nestedBlocked,
  pending,
  error,
  onOpen,
  onCreate,
}: {
  subtasks: BoardTask[];
  canWrite: boolean;
  nestedBlocked: boolean;
  pending: boolean;
  error?: string;
  onOpen: (taskId: string) => void;
  onCreate: (title: string) => Promise<void>;
}) {
  const { t } = useTranslation("task");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");

  return (
    <section>
      <h3 className="text-label font-medium text-neutral-900">{t("subtasksTitle")}</h3>
      {subtasks.length === 0 ? (
        <p className="mt-2 text-caption text-neutral-500">{t("subtasksEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {subtasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => onOpen(task.id)}
                className="w-full border border-neutral-200 bg-white px-2 py-1.5 text-left text-body text-neutral-900 hover:border-brand-400"
              >
                {task.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      {canWrite && !nestedBlocked ? (
        open ? (
          <form
            className="mt-2 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const next = title.trim();
              if (!next || pending) {
                return;
              }
              void onCreate(next)
                .then(() => {
                  setTitle("");
                  setOpen(false);
                })
                .catch(() => undefined);
            }}
          >
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t("addSubtaskPlaceholder")}
              className="w-full border border-neutral-200 bg-white px-2 py-1.5 text-body outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-50"
            />
            {error ? <p className="text-caption text-danger">{error}</p> : null}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={pending || !title.trim()}
                className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
              >
                {t("addSubtaskSubmit")}
              </button>
              <button
                type="button"
                className="px-2.5 py-1 text-caption text-neutral-700"
                onClick={() => {
                  setOpen(false);
                  setTitle("");
                }}
              >
                {t("addSubtaskCancel")}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="mt-2 text-caption font-medium text-brand-500 hover:text-brand-600"
            onClick={() => setOpen(true)}
          >
            {t("addSubtask")}
          </button>
        )
      ) : null}
    </section>
  );
}
