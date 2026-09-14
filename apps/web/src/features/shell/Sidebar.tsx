import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";

const placeholders = ["navBoard", "navTable", "navGantt", "navFiles", "navReports"] as const;

export function Sidebar() {
  const { t } = useTranslation("common");

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-neutral-200 bg-white py-3">
      <NavLink
        to="/"
        end
        className={({ isActive }) =>
          `border-l-2 px-4 py-2 text-body ${
            isActive
              ? "border-brand-500 font-medium text-brand-500"
              : "border-transparent text-neutral-700 hover:bg-neutral-50"
          }`
        }
      >
        {t("navHome")}
      </NavLink>
      {placeholders.map((key) => (
        <span
          key={key}
          aria-disabled="true"
          title={t("comingSoon")}
          className="cursor-not-allowed border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
        >
          {t(key)}
        </span>
      ))}
    </aside>
  );
}
