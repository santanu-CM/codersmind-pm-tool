import { Outlet } from "react-router-dom";
import { OrgProvider } from "./OrgContext";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell() {
  return (
    <OrgProvider>
      <div className="flex h-screen flex-col bg-white">
        <TopBar />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main className="min-w-0 flex-1 overflow-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </OrgProvider>
  );
}
