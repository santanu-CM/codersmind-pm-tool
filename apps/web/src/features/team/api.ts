import { apiRequest } from "../../lib/api";
import type { OrgMember } from "../board/api";

export type OrgRole = "admin" | "manager" | "member" | "client";

export type InviteStatus = "pending" | "accepted" | "expired" | "revoked";

export type OrgInvite = {
  id: string;
  orgId: string;
  email: string;
  role: OrgRole;
  status: InviteStatus | string;
  expiresAt: string;
  createdAt: string;
  invitedByUserId: string;
  invitedByName: string;
};

export type { OrgMember };

export function listOrgMembers(accessToken: string, orgId: string) {
  return apiRequest<{ members: OrgMember[] }>(`/api/v1/orgs/${orgId}/members`, {
    accessToken,
    orgId,
  }).then((data) => data.members);
}

export function listOrgInvites(accessToken: string, orgId: string) {
  return apiRequest<{ invites: OrgInvite[] }>(`/api/v1/orgs/${orgId}/invites`, {
    accessToken,
    orgId,
  }).then((data) => data.invites);
}

export function createOrgInvite(
  accessToken: string,
  orgId: string,
  body: { email: string; role: OrgRole },
) {
  return apiRequest<OrgInvite>(`/api/v1/orgs/${orgId}/invites`, {
    method: "POST",
    accessToken,
    orgId,
    body,
  });
}

export function setOrgMemberDisabled(
  accessToken: string,
  orgId: string,
  userId: string,
  disabled: boolean,
) {
  return apiRequest<{
    member: { orgId: string; userId: string; role: string; disabledAt: string | null };
  }>(`/api/v1/orgs/${orgId}/members/${userId}`, {
    method: "PATCH",
    accessToken,
    orgId,
    body: { disabled },
  }).then((data) => data.member);
}
