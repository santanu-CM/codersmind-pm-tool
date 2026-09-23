import { NavLink, Outlet, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function TasksLayout() {
  const { t } = useTranslation("common");
  const { projectId } = useParams();
  const base = `/projects/${projectId}/tasks`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-neutral-200 px-6 py-2">
        <NavLink
          to={`${base}/board`}
          className={({ isActive }) =>
            `px-2.5 py-1 text-caption font-medium ${
              isActive
                ? "bg-brand-50 text-brand-500"
                : "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
            }`
          }
        >
          {t("taskViewBoard")}
        </NavLink>
        <NavLink
          to={`${base}/table`}
          className={({ isActive }) =>
            `px-2.5 py-1 text-caption font-medium ${
              isActive
                ? "bg-brand-50 text-brand-500"
                : "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
            }`
          }
        >
          {t("taskViewTable")}
        </NavLink>
      </div>
      <div className="min-h-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
