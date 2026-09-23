import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useOrg } from "../shell/OrgContext";
import { useProject } from "../shell/ProjectContext";

const tabs: { segment: string; key: string; match: (pathname: string, projectId: string) => boolean }[] =
  [
    {
      segment: "overview",
      key: "projectTabOverview",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/overview`),
    },
    {
      segment: "discussion",
      key: "projectTabDiscussion",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/discussion`),
    },
    {
      segment: "tasks/board",
      key: "projectTabTask",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/tasks`),
    },
    {
      segment: "gantt",
      key: "projectTabGantt",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/gantt`),
    },
    {
      segment: "files",
      key: "projectTabFiles",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/files`),
    },
    {
      segment: "reports",
      key: "projectTabReports",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/reports`),
    },
    {
      segment: "time",
      key: "projectTabTime",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/time`),
    },
    {
      segment: "calendar",
      key: "projectTabCalendar",
      match: (pathname, projectId) => pathname.includes(`/projects/${projectId}/calendar`),
    },
  ];

export function ProjectLayout() {
  const { t } = useTranslation("common");
  const { projectId: pathProjectId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { orgId, ready: orgReady } = useOrg();
  const { projectsResolved, projects, projectId, setProjectId, current } = useProject();

  useEffect(() => {
    if (!orgReady || !projectsResolved || !pathProjectId) {
      return;
    }
    if (!orgId) {
      navigate("/", { replace: true });
      return;
    }
    if (projects.some((project) => project.id === pathProjectId)) {
      if (projectId !== pathProjectId) {
        setProjectId(pathProjectId);
      }
      return;
    }
    navigate("/projects", { replace: true });
  }, [
    orgReady,
    orgId,
    pathProjectId,
    projectsResolved,
    projects,
    projectId,
    setProjectId,
    navigate,
  ]);

  const projectName =
    current && current.id === pathProjectId
      ? current.name
      : projects.find((project) => project.id === pathProjectId)?.name;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-neutral-200 px-6 pt-4">
        <h1 className="text-heading font-semibold text-neutral-900">
          {projectName ?? t("loading")}
        </h1>
        <nav className="mt-3 flex gap-1 overflow-x-auto" aria-label={t("projectTabsLabel")}>
          {tabs.map((tab) => {
            const active = pathProjectId
              ? tab.match(location.pathname, pathProjectId)
              : false;
            return (
              <NavLink
                key={tab.segment}
                to={tab.segment}
                className={`shrink-0 border-b-2 px-3 py-2 text-label ${
                  active
                    ? "border-brand-500 font-medium text-brand-500"
                    : "border-transparent text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {t(tab.key)}
              </NavLink>
            );
          })}
        </nav>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}
