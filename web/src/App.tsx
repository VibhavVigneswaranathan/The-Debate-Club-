import { useEffect, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./state/auth";
import { configMissing } from "./lib/supabase";
import { applyAccent, MANAGER_ACCENT, NEUTRAL_ACCENT } from "./lib/theme";
import { FullPageSpinner, Banner } from "./components/ui";
import { Toasts } from "./components/Shared";
import type { Role } from "./lib/types";
import Login from "./pages/Login";
import { Forgot, ResetPassword } from "./pages/Recover";
import ManagerDashboard from "./pages/manager/Dashboard";
import TeacherLayout from "./pages/teacher/Layout";
import TeacherDashboard from "./pages/teacher/Dashboard";
import Profile from "./pages/teacher/Profile";
import DebateScope from "./pages/teacher/DebateScope";
import Randomisation from "./pages/teacher/Randomisation";
import Questions from "./pages/teacher/Questions";
import Controls from "./pages/teacher/Controls";
import Join from "./pages/student/Join";
import StudentApp from "./pages/student/StudentApp";
import Portal from "./pages/student/Portal";
import Research from "./pages/student/Research";
import TeamRoom from "./pages/student/TeamRoom";

const HOME: Record<Role, string> = { manager: "/manager", teacher: "/t", student: "/s" };

function Guard({ role, children }: { role: Role; children: ReactNode }) {
  const { loading, role: mine } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!mine) return <Navigate to={role === "student" ? "/join" : "/login"} replace />;
  if (mine !== role) return <Navigate to={HOME[mine]} replace />;
  return <>{children}</>;
}

function RootRedirect() {
  const { loading, role } = useAuth();
  if (loading) return <FullPageSpinner />;
  return <Navigate to={role ? HOME[role] : "/login"} replace />;
}

export default function App() {
  const { role } = useAuth();
  useEffect(() => { applyAccent(role === "manager" ? MANAGER_ACCENT : NEUTRAL_ACCENT); }, [role]);
  if (configMissing) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <Banner kind="error">Missing configuration. Copy <code>.env.example</code> to <code>.env</code> and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</Banner>
      </div>
    );
  }
  return (
    <>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/join" element={<Join />} />

        <Route path="/manager" element={<Guard role="manager"><ManagerDashboard /></Guard>} />

        <Route path="/t" element={<Guard role="teacher"><TeacherLayout /></Guard>}>
          <Route index element={<TeacherDashboard />} />
          <Route path="profile" element={<Profile />} />
          <Route path="d/:debateId" element={<DebateScope />}>
            <Route index element={<Navigate to="controls" replace />} />
            <Route path="randomisation" element={<Randomisation />} />
            <Route path="questions" element={<Questions />} />
            <Route path="controls" element={<Controls />} />
          </Route>
        </Route>

        <Route path="/s" element={<Guard role="student"><StudentApp /></Guard>}>
          <Route index element={<Portal />} />
          <Route path="research" element={<Research />} />
          <Route path="team" element={<TeamRoom />} />
        </Route>
        <Route path="*" element={<RootRedirect />} />
      </Routes>
      <Toasts />
    </>
  );
}
