import { apiRequest } from "../../lib/api";

export type Organization = {
  id: string;
  name: string;
  slug: string;
  role: string;
};

export function listMyOrgs(accessToken: string) {
  return apiRequest<{ organizations: Organization[] }>("/api/v1/orgs", { accessToken }).then(
    (data) => data.organizations,
  );
}
