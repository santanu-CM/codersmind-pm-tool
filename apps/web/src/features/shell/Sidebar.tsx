import type { LucideIcon } from "lucide-react";
import { ChartColumn, ChartGantt, Columns3, Folder, House, Table2 } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useProject } from "./ProjectContext";

const placeholders: { key: "navFiles" | "navReports"; icon: LucideIcon }[] = [
  { key: "navFiles", icon: Folder },
  { key: "navReports", icon: ChartColumn },
];

const iconProps = { size: 16, strokeWidth: 1.75, "aria-hidden": true as const };

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 border-l-2 px-4 py-2 text-body ${
    isActive
      ? "border-brand-500 bg-brand-50 font-medium text-brand-500"
      : "border-transparent text-neutral-700 hover:bg-neutral-50"
  }`;

export function Sidebar() {
  const { t } = useTranslation("common");
  const { current } = useProject();
  const boardTo = current ? `/projects/${current.id}/board` : undefined;
  const tableTo = current ? `/projects/${current.id}/table` : undefined;
  const ganttTo = current ? `/projects/${current.id}/gantt` : undefined;

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-neutral-200 bg-white py-3">
      <NavLink
        to="/"
        end
        className={({ isActive }) =>
          `flex items-center gap-2 border-l-2 px-4 py-2 text-body ${
            isActive
              ? "border-brand-500 bg-brand-50 font-medium text-brand-500"
              : "border-transparent text-neutral-700 hover:bg-neutral-50"
          }`
        }
      >
        <House {...iconProps} />
        {t("navHome")}
      </NavLink>
      <div className="mt-3">
        <p className="px-4 pb-1 text-caption font-medium uppercase tracking-wide text-neutral-500">
          {t("projectSwitcherLabel")}
        </p>
        {boardTo ? (
          <NavLink to={boardTo} className={navClass}>
            <Columns3 {...iconProps} />
            {t("navBoard")}
          </NavLink>
        ) : (
          <span
            aria-disabled="true"
            title={t("projectSwitcherUnavailable")}
            className="flex cursor-not-allowed items-center gap-2 border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
          >
            <Columns3 {...iconProps} />
            {t("navBoard")}
          </span>
        )}
        {tableTo ? (
          <NavLink to={tableTo} className={navClass}>
            <Table2 {...iconProps} />
            {t("navTable")}
          </NavLink>
        ) : (
          <span
            aria-disabled="true"
            title={t("projectSwitcherUnavailable")}
            className="flex cursor-not-allowed items-center gap-2 border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
          >
            <Table2 {...iconProps} />
            {t("navTable")}
          </span>
        )}
        {ganttTo ? (
          <NavLink to={ganttTo} className={navClass}>
            <ChartGantt {...iconProps} />
            {t("navGantt")}
          </NavLink>
        ) : (
          <span
            aria-disabled="true"
            title={t("projectSwitcherUnavailable")}
            className="flex cursor-not-allowed items-center gap-2 border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
          >
            <ChartGantt {...iconProps} />
            {t("navGantt")}
          </span>
        )}
        {placeholders.map(({ key, icon: Icon }) => (
          <span
            key={key}
            aria-disabled="true"
            title={t("comingSoon")}
            className="flex cursor-not-allowed items-center gap-2 border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
          >
            <Icon {...iconProps} />
            {t(key)}
          </span>
        ))}
      </div>
    </aside>
  );
}
