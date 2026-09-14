import { apiRequest } from "../../lib/api";
import type { SessionUser } from "../../lib/sessionStorage";

export type LoginResponse = {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    name: string;
    timezone: string;
  };
  orgs: { orgId: string; role: string }[];
  isPlatformSuperAdmin: boolean;
};

export type RefreshResponse = {
  accessToken: string;
  refreshToken: string;
};

export function toSessionUser(data: LoginResponse): SessionUser {
  return {
    id: data.user.id,
    email: data.user.email,
    name: data.user.name,
    timezone: data.user.timezone,
    orgs: data.orgs,
    isPlatformSuperAdmin: data.isPlatformSuperAdmin,
  };
}

export function loginRequest(body: { email: string; password: string }) {
  return apiRequest<LoginResponse>("/api/v1/auth/login", { method: "POST", body });
}

export function refreshRequest(refreshToken: string) {
  return apiRequest<RefreshResponse>("/api/v1/auth/refresh", {
    method: "POST",
    body: { refreshToken },
  });
}

export function logoutRequest(refreshToken: string) {
  return apiRequest<{ revoked: boolean }>("/api/v1/auth/logout", {
    method: "POST",
    body: { refreshToken },
  });
}

export function requestPasswordReset(email: string) {
  return apiRequest<{ accepted: boolean }>("/api/v1/auth/password-reset/request", {
    method: "POST",
    body: { email },
  });
}

export function confirmPasswordReset(body: { token: string; password: string }) {
  return apiRequest<{ reset: boolean }>("/api/v1/auth/password-reset/confirm", {
    method: "POST",
    body,
  });
}

export function acceptInvite(body: { token: string; name: string; password: string }) {
  return apiRequest<{ userId: string; orgId: string; role: string }>("/api/v1/invites/accept", {
    method: "POST",
    body,
  });
}
