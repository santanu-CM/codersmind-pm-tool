import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "./AuthContext";

export function ProtectedRoute() {
  const { ready, accessToken } = useAuth();
  const location = useLocation();
  const { t } = useTranslation("common");

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-body text-neutral-500">
        {t("loading")}
      </div>
    );
  }

  if (!accessToken) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}

export function GuestRoute() {
  const { ready, accessToken } = useAuth();
  const { t } = useTranslation("common");

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-body text-neutral-500">
        {t("loading")}
      </div>
    );
  }

  if (accessToken) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
