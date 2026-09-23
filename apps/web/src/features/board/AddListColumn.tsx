import { useState } from "react";
import { useTranslation } from "react-i18next";

export function AddListColumn({
  onSubmit,
  pending,
  error,
}: {
  onSubmit: (name: string) => Promise<void> | void;
  pending: boolean;
  error?: string;
}) {
  const { t } = useTranslation("board");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  if (!open) {
    return (
      <section className="flex w-72 shrink-0 flex-col border border-dashed border-neutral-300 bg-white">
        <button
          type="button"
          className="flex min-h-40 flex-1 items-start px-3 py-2 text-left text-label font-medium text-brand-500 hover:bg-neutral-50 hover:text-brand-600"
          onClick={() => setOpen(true)}
        >
          {t("addList")}
        </button>
      </section>
    );
  }

  return (
    <section className="flex w-72 shrink-0 flex-col border border-neutral-200 bg-neutral-50">
      <form
        className="space-y-2 px-3 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next || pending) {
            return;
          }
          void Promise.resolve(onSubmit(next))
            .then(() => {
              setName("");
              setOpen(false);
            })
            .catch(() => undefined);
        }}
      >
        <label className="sr-only" htmlFor="add-list-name">
          {t("addListPlaceholder")}
        </label>
        <input
          id="add-list-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("addListPlaceholder")}
          autoFocus
          maxLength={120}
          className="field w-full"
        />
        {error ? (
          <p className="text-caption text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending || !name.trim()}
            className="btn-primary px-2.5 py-1 text-caption"
          >
            {t("addListSubmit")}
          </button>
          <button
            type="button"
            className="btn-quiet px-2.5 py-1 text-caption"
            onClick={() => {
              setOpen(false);
              setName("");
            }}
          >
            {t("addListCancel")}
          </button>
        </div>
      </form>
    </section>
  );
}
