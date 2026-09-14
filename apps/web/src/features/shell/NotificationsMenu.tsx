import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDismiss } from "./useDismiss";

export function NotificationsMenu() {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, rootRef);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("notificationsLabel")}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center border border-neutral-200 text-neutral-700 hover:bg-neutral-50"
      >
        <BellIcon />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={t("notificationsLabel")}
          className="absolute right-0 z-20 mt-1 w-72 border border-neutral-200 bg-white p-4"
        >
          <p className="text-label font-medium text-neutral-900">{t("notificationsLabel")}</p>
          <p className="mt-2 text-body text-neutral-700">{t("notificationsEmpty")}</p>
        </div>
      ) : null}
    </div>
  );
}

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 9a6 6 0 1 1 12 0c0 3.5 1.5 5.5 2 6H4c.5-.5 2-2.5 2-6Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
