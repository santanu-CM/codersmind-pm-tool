import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiErrorMessage } from "../auth/formErrors";
import { useAuth } from "../auth/AuthContext";
import { UserAvatar } from "../board/UserAvatar";
import { useOrg } from "../shell/OrgContext";
import {
  createOrgInvite,
  listOrgInvites,
  listOrgMembers,
  setOrgMemberDisabled,
  type InviteStatus,
  type OrgInvite,
  type OrgMember,
  type OrgRole,
} from "./api";
import { canManageTeam, inviteRolesForActor } from "./permissions";

type TeamTab = "members" | "invites" | "invite";
type InviteFilter = "all" | InviteStatus;

const INVITE_FILTERS: InviteFilter[] = ["all", "pending", "accepted", "expired", "revoked"];

function formatDateTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

function inviteStatusTone(status: string): string {
  switch (status) {
    case "accepted":
      return "bg-success-bg text-success";
    case "pending":
      return "bg-warning-bg text-warning";
    case "expired":
      return "bg-neutral-50 text-neutral-700";
    case "revoked":
      return "bg-danger-bg text-danger";
    default:
      return "bg-neutral-50 text-neutral-700";
  }
}

function filterInvites(invites: OrgInvite[], filter: InviteFilter): OrgInvite[] {
  if (filter === "all") {
    return invites;
  }
  return invites.filter((invite) => invite.status === filter);
}

function isDisabled(member: OrgMember): boolean {
  return Boolean(member.disabledAt);
}

function matchesMemberSearch(member: OrgMember, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return (
    member.name.toLowerCase().includes(needle) || member.email.toLowerCase().includes(needle)
  );
}

/** CSV cell escaping + formula-injection guard for spreadsheet export. */
function csvCell(value: string): string {
  let text = value.replace(/\r\n|\n|\r/g, " ");
  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function downloadMembersCsv(
  members: OrgMember[],
  labels: { name: string; email: string; role: string; status: string; active: string; disabled: string },
  roleLabel: (role: string) => string,
  orgSlug: string,
) {
  const header = [labels.name, labels.email, labels.role, labels.status].map(csvCell).join(",");
  const rows = members.map((member) =>
    [
      member.name,
      member.email,
      roleLabel(member.role),
      isDisabled(member) ? labels.disabled : labels.active,
    ]
      .map(csvCell)
      .join(","),
  );
  const body = `\uFEFF${[header, ...rows].join("\n")}`;
  const blob = new Blob([body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `${orgSlug || "org"}-members-${stamp}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function tabClass(active: boolean): string {
  return `px-2.5 py-1 text-caption font-medium ${
    active
      ? "bg-brand-50 text-brand-500"
      : "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
  }`;
}

export function TeamPage() {
  const { t } = useTranslation("team");
  const { t: tc } = useTranslation("common");
  const { accessToken, user } = useAuth();
  const { orgId, current: org, ready: orgReady } = useOrg();
  const queryClient = useQueryClient();
  const canManage = canManageTeam(org?.role);
  const roleOptions = inviteRolesForActor(org?.role);
  const timeZone = user?.timezone ?? "UTC";

  const [tab, setTab] = useState<TeamTab>("members");
  const [memberSearch, setMemberSearch] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("member");
  const [inviteSuccess, setInviteSuccess] = useState(false);
  const [inviteFilter, setInviteFilter] = useState<InviteFilter>("all");

  const membersQuery = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => listOrgMembers(accessToken!, orgId!),
    enabled: Boolean(accessToken && orgId),
  });

  const invitesQuery = useQuery({
    queryKey: ["org-invites", orgId],
    queryFn: () => listOrgInvites(accessToken!, orgId!),
    enabled: Boolean(accessToken && orgId && canManage && (tab === "invites" || tab === "invite")),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      createOrgInvite(accessToken!, orgId!, {
        email: email.trim().toLowerCase(),
        role,
      }),
    onSuccess: async () => {
      setEmail("");
      setInviteSuccess(true);
      await queryClient.invalidateQueries({ queryKey: ["org-invites", orgId] });
    },
    onMutate: () => {
      setInviteSuccess(false);
    },
  });

  const disableMutation = useMutation({
    mutationFn: (input: { userId: string; disabled: boolean }) =>
      setOrgMemberDisabled(accessToken!, orgId!, input.userId, input.disabled),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["org-members", orgId] });
    },
  });

  const allMembers = membersQuery.data ?? [];
  const filteredMembers = useMemo(
    () => allMembers.filter((member) => matchesMemberSearch(member, memberSearch)),
    [allMembers, memberSearch],
  );

  const allInvites = invitesQuery.data ?? [];
  const filteredInvites = useMemo(
    () => filterInvites(allInvites, inviteFilter),
    [allInvites, inviteFilter],
  );

  useEffect(() => {
    if (roleOptions.length > 0 && !roleOptions.includes(role)) {
      setRole(roleOptions[0]);
    }
  }, [roleOptions, role]);

  useEffect(() => {
    if (!canManage && tab !== "members") {
      setTab("members");
    }
  }, [canManage, tab]);

  if (!orgReady) {
    return (
      <div className="px-8 py-10">
        <p className="text-body text-neutral-700">{t("loading")}</p>
      </div>
    );
  }

  if (!orgId) {
    return (
      <div className="px-8 py-10">
        <h1 className="text-heading font-semibold text-neutral-900">{t("noOrgTitle")}</h1>
        <p className="mt-2 text-body text-neutral-700">{t("noOrgBody")}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-8 py-10">
      <h1 className="text-heading font-semibold text-neutral-900">{t("title")}</h1>
      <p className="mt-2 text-body text-neutral-700">{t("subtitle")}</p>

      {canManage ? (
        <div className="mt-6 flex flex-wrap items-center gap-1 border-b border-neutral-200 pb-2">
          <button type="button" className={tabClass(tab === "members")} onClick={() => setTab("members")}>
            {t("tabs.members")}
          </button>
          <button type="button" className={tabClass(tab === "invites")} onClick={() => setTab("invites")}>
            {t("tabs.invites")}
          </button>
          <button type="button" className={tabClass(tab === "invite")} onClick={() => setTab("invite")}>
            {t("tabs.invite")}
          </button>
        </div>
      ) : null}

      {tab === "members" ? (
        <section className={canManage ? "mt-6" : "mt-6"}>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[14rem] flex-1">
              <span className="sr-only">{t("membersSearch")}</span>
              <input
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
                placeholder={t("membersSearch")}
                className="field w-full"
              />
            </label>
            {canManage ? (
              <button
                type="button"
                className="btn-quiet border border-neutral-200 px-3 py-1.5 text-caption"
                disabled={filteredMembers.length === 0}
                onClick={() => {
                  downloadMembersCsv(
                    filteredMembers,
                    {
                      name: t("columns.name"),
                      email: t("columns.email"),
                      role: t("columns.role"),
                      status: t("columns.status"),
                      active: t("memberStatus.active"),
                      disabled: t("memberStatus.disabled"),
                    },
                    (memberRole) => t(`roles.${memberRole}`, { defaultValue: memberRole }),
                    org?.slug ?? orgId,
                  );
                }}
              >
                {t("exportCsv")}
              </button>
            ) : null}
          </div>

          {membersQuery.isPending ? (
            <p className="mt-4 text-body text-neutral-700">{t("loading")}</p>
          ) : membersQuery.isError ? (
            <p className="mt-4 text-body text-danger" role="alert">
              {apiErrorMessage(tc, membersQuery.error)}
            </p>
          ) : allMembers.length === 0 ? (
            <p className="mt-4 text-body text-neutral-700">{t("membersEmpty")}</p>
          ) : filteredMembers.length === 0 ? (
            <p className="mt-4 text-body text-neutral-700">{t("membersNoMatches")}</p>
          ) : (
            <div className="mt-4 overflow-x-auto border border-neutral-200">
              <table className="w-full min-w-[32rem] text-left text-body">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-caption text-neutral-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("columns.name")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.email")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.role")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.status")}</th>
                    {canManage ? (
                      <th className="px-3 py-2 font-medium">{t("columns.actions")}</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((member) => {
                    const disabled = isDisabled(member);
                    const isSelf = member.userId === user?.id;
                    return (
                      <tr
                        key={member.userId}
                        className={`border-b border-neutral-200 last:border-b-0 even:bg-neutral-50 hover:bg-brand-50 ${
                          disabled ? "text-neutral-500" : ""
                        }`}
                      >
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <UserAvatar
                              person={{ userId: member.userId, name: member.name }}
                              size="md"
                            />
                            <span
                              className={`font-medium ${disabled ? "text-neutral-500" : "text-neutral-900"}`}
                            >
                              {member.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2">{member.email}</td>
                        <td className="px-3 py-2">
                          {t(`roles.${member.role}`, { defaultValue: member.role })}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block px-1.5 py-0.5 text-caption font-medium ${
                              disabled ? "bg-danger-bg text-danger" : "bg-success-bg text-success"
                            }`}
                          >
                            {disabled ? t("memberStatus.disabled") : t("memberStatus.active")}
                          </span>
                        </td>
                        {canManage ? (
                          <td className="px-3 py-2">
                            {isSelf ? (
                              <span className="text-caption text-neutral-500">—</span>
                            ) : (
                              <button
                                type="button"
                                className={`text-caption font-medium hover:underline disabled:opacity-50 ${
                                  disabled ? "text-brand-500" : "text-danger"
                                }`}
                                disabled={disableMutation.isPending}
                                onClick={() => {
                                  const confirmKey = disabled
                                    ? "reactivateConfirm"
                                    : "deactivateConfirm";
                                  if (!window.confirm(t(confirmKey, { name: member.name }))) {
                                    return;
                                  }
                                  disableMutation.mutate({
                                    userId: member.userId,
                                    disabled: !disabled,
                                  });
                                }}
                              >
                                {disabled ? t("reactivate") : t("deactivate")}
                              </button>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {disableMutation.isError ? (
            <p className="mt-2 text-caption text-danger" role="alert">
              {apiErrorMessage(tc, disableMutation.error)}
            </p>
          ) : null}
        </section>
      ) : null}

      {tab === "invite" && canManage ? (
        <section className="section-well mt-6 p-4">
          <h2 className="text-subtitle font-medium text-neutral-900">{t("inviteFormTitle")}</h2>
          <p className="mt-1 text-caption text-neutral-600">{t("inviteHint")}</p>
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!email.trim() || inviteMutation.isPending || roleOptions.length === 0) {
                return;
              }
              inviteMutation.mutate();
            }}
          >
            <label className="block">
              <span className="text-caption text-neutral-600">{t("inviteEmail")}</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoComplete="email"
                className="field mt-1 w-full"
              />
            </label>
            <label className="block">
              <span className="text-caption text-neutral-600">{t("inviteRole")}</span>
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as OrgRole)}
                className="field mt-1 w-full"
              >
                {roleOptions.map((option) => (
                  <option key={option} value={option}>
                    {t(`roles.${option}`)}
                  </option>
                ))}
              </select>
            </label>
            {inviteSuccess ? (
              <p className="text-caption text-success" role="status">
                {t("inviteSuccess")}
              </p>
            ) : null}
            {inviteMutation.isError ? (
              <p className="text-caption text-danger" role="alert">
                {apiErrorMessage(tc, inviteMutation.error)}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={inviteMutation.isPending || !email.trim()}
              className="btn-primary px-3 py-1.5 text-caption"
            >
              {t("inviteSubmit")}
            </button>
          </form>
        </section>
      ) : null}

      {tab === "invites" && canManage ? (
        <section className="mt-6">
          <div className="flex flex-wrap items-center gap-1 border-b border-neutral-200 pb-2">
            {INVITE_FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                className={tabClass(inviteFilter === filter)}
                onClick={() => setInviteFilter(filter)}
              >
                {t(`inviteFilters.${filter}`)}
              </button>
            ))}
          </div>

          {invitesQuery.isPending ? (
            <p className="mt-3 text-body text-neutral-700">{t("loading")}</p>
          ) : invitesQuery.isError ? (
            <p className="mt-3 text-body text-danger" role="alert">
              {apiErrorMessage(tc, invitesQuery.error)}
            </p>
          ) : filteredInvites.length === 0 ? (
            <p className="mt-3 text-body text-neutral-700">
              {allInvites.length === 0 ? t("invitesEmptyAll") : t("invitesEmpty")}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto border border-neutral-200">
              <table className="w-full min-w-[40rem] text-left text-body">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-caption text-neutral-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("columns.email")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.role")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.status")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.invitedBy")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.sent")}</th>
                    <th className="px-3 py-2 font-medium">{t("columns.expires")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvites.map((invite) => (
                    <tr
                      key={invite.id}
                      className="border-b border-neutral-200 last:border-b-0 even:bg-neutral-50 hover:bg-brand-50"
                    >
                      <td className="px-3 py-2 font-medium text-neutral-900">{invite.email}</td>
                      <td className="px-3 py-2 text-neutral-700">{t(`roles.${invite.role}`)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block px-1.5 py-0.5 text-caption font-medium ${inviteStatusTone(invite.status)}`}
                        >
                          {t(`inviteStatus.${invite.status}`, { defaultValue: invite.status })}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-neutral-700">{invite.invitedByName}</td>
                      <td className="px-3 py-2 text-neutral-700">
                        {formatDateTime(invite.createdAt, timeZone)}
                      </td>
                      <td className="px-3 py-2 text-neutral-700">
                        {formatDateTime(invite.expiresAt, timeZone)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
