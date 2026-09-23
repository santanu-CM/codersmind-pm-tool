import { Navigate, Route, Routes } from "react-router-dom";
import { ForgotPasswordPage } from "./features/auth/ForgotPasswordPage";
import { GuestRoute, ProtectedRoute } from "./features/auth/ProtectedRoute";
import { InviteAcceptPage } from "./features/auth/InviteAcceptPage";
import { LoginPage } from "./features/auth/LoginPage";
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage";
import { BoardPage } from "./features/board/BoardPage";
import { GanttPage } from "./features/gantt/GanttPage";
import { AppShell } from "./features/shell/AppShell";
import { HomePage } from "./features/shell/HomePage";
import { TablePage } from "./features/table/TablePage";

export function App() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invite/accept" element={<InviteAcceptPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/projects/:projectId/board" element={<BoardPage />} />
          <Route path="/projects/:projectId/table" element={<TablePage />} />
          <Route path="/projects/:projectId/gantt" element={<GanttPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
