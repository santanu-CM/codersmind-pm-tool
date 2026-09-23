import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { bindAuthSession } from "../../lib/authSession";
import type { SessionUser } from "../../lib/sessionStorage";
import {
  clearSession,
  readRefreshToken,
  readSessionUser,
  writeRefreshToken,
  writeSessionUser,
} from "../../lib/sessionStorage";
import { loginRequest, logoutRequest, refreshRequest, toSessionUser, type LoginResponse } from "./api";

type AuthContextValue = {
  ready: boolean;
  accessToken: string | null;
  user: SessionUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const accessTokenRef = useRef<string | null>(null);

  const setAccessTokenBoth = useCallback((token: string | null) => {
    accessTokenRef.current = token;
    setAccessToken(token);
  }, []);

  const clearAuthState = useCallback(() => {
    clearSession();
    accessTokenRef.current = null;
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    bindAuthSession({
      getAccessToken: () => accessTokenRef.current,
      setAccessToken: setAccessTokenBoth,
      onSessionInvalid: () => {
        accessTokenRef.current = null;
        setAccessToken(null);
        setUser(null);
      },
    });
    return () => {
      bindAuthSession(null);
    };
  }, [setAccessTokenBoth]);

  const applyLogin = useCallback(
    (data: LoginResponse) => {
      const nextUser = toSessionUser(data);
      writeRefreshToken(data.refreshToken);
      writeSessionUser(nextUser);
      setAccessTokenBoth(data.accessToken);
      setUser(nextUser);
    },
    [setAccessTokenBoth],
  );

  useEffect(() => {
    const refreshToken = readRefreshToken();
    const storedUser = readSessionUser();
    if (!refreshToken || !storedUser) {
      clearSession();
      setReady(true);
      return;
    }

    let cancelled = false;
    void refreshRequest(refreshToken)
      .then((tokens) => {
        if (cancelled) {
          return;
        }
        writeRefreshToken(tokens.refreshToken);
        setAccessTokenBoth(tokens.accessToken);
        setUser(storedUser);
      })
      .catch(() => {
        if (!cancelled) {
          clearAuthState();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearAuthState, setAccessTokenBoth]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const data = await loginRequest({ email, password });
      applyLogin(data);
    },
    [applyLogin],
  );

  const signOut = useCallback(async () => {
    const refreshToken = readRefreshToken();
    if (refreshToken) {
      try {
        await logoutRequest(refreshToken);
      } catch {
        // Session is cleared locally either way.
      }
    }
    clearAuthState();
  }, [clearAuthState]);

  const value = useMemo(
    () => ({ ready, accessToken, user, signIn, signOut }),
    [ready, accessToken, user, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
