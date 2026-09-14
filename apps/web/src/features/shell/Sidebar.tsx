import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useProject } from "./ProjectContext";

const placeholders = ["navTable", "navGantt", "navFiles", "navReports"] as const;

export function Sidebar() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const location = useLocation();
  const { projects, current, setProjectId } = useProject();
  const boardTo = current ? `/projects/${current.id}/board` : undefined;
  const onBoard = location.pathname.endsWith("/board");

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
      {projects.length > 0 ? (
        <div className="mt-3">
          <p className="px-4 pb-1 text-caption font-medium uppercase tracking-wide text-neutral-500">
            {t("projectSwitcherLabel")}
          </p>
          {projects.map((project) => {
            const selected = project.id === current?.id;
            return (
              <button
                key={project.id}
                type="button"
                aria-current={selected ? "true" : undefined}
                className={`block w-full border-l-2 px-4 py-2 text-left text-body ${
                  selected
                    ? "border-brand-500 font-medium text-brand-500"
                    : "border-transparent text-neutral-700 hover:bg-neutral-50"
                }`}
                onClick={() => {
                  setProjectId(project.id);
                  if (onBoard) {
                    navigate(`/projects/${project.id}/board`);
                  }
                }}
              >
                {project.name}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="mt-3">
        {boardTo ? (
          <NavLink
            to={boardTo}
            className={({ isActive }) =>
              `border-l-2 px-4 py-2 text-body ${
                isActive
                  ? "border-brand-500 font-medium text-brand-500"
                  : "border-transparent text-neutral-700 hover:bg-neutral-50"
              }`
            }
          >
            {t("navBoard")}
          </NavLink>
        ) : (
          <span
            aria-disabled="true"
            title={t("projectSwitcherUnavailable")}
            className="block cursor-not-allowed border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
          >
            {t("navBoard")}
          </span>
        )}
        {placeholders.map((key) => (
          <span
            key={key}
            aria-disabled="true"
            title={t("comingSoon")}
            className="block cursor-not-allowed border-l-2 border-transparent px-4 py-2 text-body text-neutral-500"
          >
            {t(key)}
          </span>
        ))}
      </div>
    </aside>
  );
}
