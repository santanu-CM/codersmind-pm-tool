import { useState } from "react";
import { useTranslation } from "react-i18next";

export function AddTaskForm({
  listId,
  onSubmit,
  pending,
  error,
}: {
  listId: string;
  onSubmit: (title: string) => Promise<void> | void;
  pending: boolean;
  error?: string;
}) {
  const { t } = useTranslation("board");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        className="mt-2 w-full px-1 py-1.5 text-left text-caption font-medium text-brand-500 hover:text-brand-600"
        onClick={() => setOpen(true)}
      >
        {t("addTask")}
      </button>
    );
  }

  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const next = title.trim();
        if (!next || pending) {
          return;
        }
        void Promise.resolve(onSubmit(next))
          .then(() => {
            setTitle("");
            setOpen(false);
          })
          .catch(() => undefined);
      }}
    >
      <label className="sr-only" htmlFor={`add-task-${listId}`}>
        {t("addTaskPlaceholder")}
      </label>
      <input
        id={`add-task-${listId}`}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={t("addTaskPlaceholder")}
        autoFocus
        className="w-full border border-neutral-200 bg-white px-2 py-1.5 text-body text-neutral-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-50"
      />
      {error ? <p className="text-caption text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || !title.trim()}
          className="bg-brand-500 px-2.5 py-1 text-caption font-medium text-white hover:bg-brand-600 disabled:bg-brand-400"
        >
          {t("addTaskSubmit")}
        </button>
        <button
          type="button"
          className="px-2.5 py-1 text-caption text-neutral-700 hover:text-neutral-900"
          onClick={() => {
            setOpen(false);
            setTitle("");
          }}
        >
          {t("addTaskCancel")}
        </button>
      </div>
    </form>
  );
}
