import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { useDismiss } from "./useDismiss";

export function UserMenu() {
  const { t } = useTranslation("common");
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, rootRef);

  const initial = (user?.name ?? "?").slice(0, 1).toUpperCase();

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("userMenuLabel")}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 min-w-9 items-center justify-center border border-neutral-200 px-2 text-label font-medium text-neutral-900 hover:bg-neutral-50"
      >
        {initial}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 w-64 border border-neutral-200 bg-white py-2"
        >
          <div className="border-b border-neutral-200 px-3 pb-2">
            <p className="truncate text-body font-medium text-neutral-900">{user?.name}</p>
            <p className="truncate text-caption text-neutral-500">{user?.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            disabled
            title={t("comingSoon")}
            className="block w-full px-3 py-2 text-left text-body text-neutral-500"
          >
            {t("userMenuProfile")}
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-body text-neutral-900 hover:bg-neutral-50"
            onClick={() => void signOut()}
          >
            {t("signOut")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
