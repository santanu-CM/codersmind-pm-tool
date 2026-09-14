const REFRESH_KEY = "cm.pm.refreshToken";
const USER_KEY = "cm.pm.sessionUser";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  timezone: string;
  orgs: { orgId: string; role: string }[];
  isPlatformSuperAdmin: boolean;
};

export function readRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_KEY);
}

export function writeRefreshToken(token: string): void {
  sessionStorage.setItem(REFRESH_KEY, token);
}

export function clearRefreshToken(): void {
  sessionStorage.removeItem(REFRESH_KEY);
}

export function readSessionUser(): SessionUser | null {
  const raw = sessionStorage.getItem(USER_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    return null;
  }
}

export function writeSessionUser(user: SessionUser): void {
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSessionUser(): void {
  sessionStorage.removeItem(USER_KEY);
}

export function clearSession(): void {
  clearRefreshToken();
  clearSessionUser();
}
