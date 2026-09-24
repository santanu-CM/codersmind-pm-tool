import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { apiErrorMessage } from "../auth/formErrors";
import { useAuth } from "../auth/AuthContext";
import { listOrgMembers } from "../board/api";
import { useOrg } from "../shell/OrgContext";
import { useProject } from "../shell/ProjectContext";
import {
  addProjectMember,
  listProjectMembers,
  removeProjectMember,
} from "./projectMembersApi";
import { canManageProjectMembers } from "./permissions";

export function ProjectOverviewPage() {
  const { t } = useTranslation("common");
  const { t: tp } = useTranslation("projects");
  const { projectId: pathProjectId } = useParams();
  const navigate = useNavigate();
  const { accessToken } = useAuth();
  const { orgId, current: org, ready: orgReady } = useOrg();
  const { projectsResolved, projects, projectId, setProjectId } = useProject();
  const queryClient = useQueryClient();
  const canManage = canManageProjectMembers(org?.role);
  const [addUserId, setAddUserId] = useState("");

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

  const membersQuery = useQuery({
    queryKey: ["project-members", orgId, pathProjectId],
    queryFn: () => listProjectMembers(accessToken!, orgId!, pathProjectId!),
    enabled: Boolean(accessToken && orgId && pathProjectId),
  });

  const orgMembersQuery = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => listOrgMembers(accessToken!, orgId!),
    enabled: Boolean(accessToken && orgId && canManage),
  });

  const addMutation = useMutation({
    mutationFn: (userId: string) =>
      addProjectMember(accessToken!, orgId!, pathProjectId!, userId),
    onSuccess: async () => {
      setAddUserId("");
      await queryClient.invalidateQueries({
        queryKey: ["project-members", orgId, pathProjectId],
      });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) =>
      removeProjectMember(accessToken!, orgId!, pathProjectId!, userId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["project-members", orgId, pathProjectId],
      });
    },
  });

  const candidates = useMemo(() => {
    const onProject = new Set((membersQuery.data ?? []).map((row) => row.userId));
    return (orgMembersQuery.data ?? []).filter(
      (member) => !onProject.has(member.userId) && !member.disabledAt,
    );
  }, [membersQuery.data, orgMembersQuery.data]);

  if (!pathProjectId || !orgReady || !projectsResolved) {
    return (
      <div className="px-8 py-10">
        <p className="text-body text-neutral-700">{t("loading")}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-8 py-10">
      <h2 className="text-heading font-semibold text-neutral-900">{tp("overviewTitle")}</h2>
      <p className="mt-2 text-body text-neutral-700">{tp("overviewBody")}</p>

      <section className="mt-8">
        <h3 className="text-subtitle font-medium text-neutral-900">{tp("membersTitle")}</h3>

        {canManage ? (
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!addUserId || addMutation.isPending) {
                return;
              }
              addMutation.mutate(addUserId);
            }}
          >
            <label className="min-w-[14rem] flex-1">
              <span className="text-caption text-neutral-600">{tp("addMemberLabel")}</span>
              <select
                value={addUserId}
                onChange={(event) => setAddUserId(event.target.value)}
                className="field mt-1 w-full"
              >
                <option value="">{tp("addMemberPlaceholder")}</option>
                {candidates.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name} ({member.email})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={!addUserId || addMutation.isPending || candidates.length === 0}
              className="btn-primary px-3 py-1.5 text-caption"
            >
              {tp("addMemberSubmit")}
            </button>
            {candidates.length === 0 && orgMembersQuery.isSuccess ? (
              <p className="w-full text-caption text-neutral-600">{tp("addMemberNone")}</p>
            ) : null}
            {addMutation.isError ? (
              <p className="w-full text-caption text-danger" role="alert">
                {apiErrorMessage(t, addMutation.error)}
              </p>
            ) : null}
          </form>
        ) : null}

        {membersQuery.isPending ? (
          <p className="mt-4 text-body text-neutral-700">{t("loading")}</p>
        ) : membersQuery.isError ? (
          <p className="mt-4 text-body text-danger" role="alert">
            {apiErrorMessage(t, membersQuery.error)}
          </p>
        ) : (membersQuery.data?.length ?? 0) === 0 ? (
          <p className="mt-4 text-body text-neutral-700">{tp("membersEmpty")}</p>
        ) : (
          <div className="mt-4 overflow-x-auto border border-neutral-200">
            <table className="w-full min-w-[28rem] text-left text-body">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-caption text-neutral-600">
                <tr>
                  <th className="px-3 py-2 font-medium">{tp("columns.name")}</th>
                  <th className="px-3 py-2 font-medium">{tp("columns.email")}</th>
                  <th className="px-3 py-2 font-medium">{tp("columns.role")}</th>
                  {canManage ? (
                    <th className="px-3 py-2 font-medium">{tp("columns.actions")}</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {membersQuery.data!.map((member) => (
                  <tr key={member.userId} className="border-b border-neutral-200 last:border-b-0">
                    <td className="px-3 py-2 text-neutral-900">{member.name}</td>
                    <td className="px-3 py-2 text-neutral-700">{member.email}</td>
                    <td className="px-3 py-2 text-neutral-700">
                      {tp(`roles.${member.role}`, { defaultValue: member.role })}
                    </td>
                    {canManage ? (
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          className="text-caption font-medium text-danger hover:underline disabled:opacity-50"
                          disabled={removeMutation.isPending}
                          onClick={() => {
                            if (
                              !window.confirm(
                                tp("removeConfirm", { name: member.name }),
                              )
                            ) {
                              return;
                            }
                            removeMutation.mutate(member.userId);
                          }}
                        >
                          {tp("removeMember")}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {removeMutation.isError ? (
          <p className="mt-2 text-caption text-danger" role="alert">
            {apiErrorMessage(t, removeMutation.error)}
          </p>
        ) : null}
      </section>
    </div>
  );
}
