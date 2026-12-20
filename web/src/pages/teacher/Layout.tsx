import { Link, NavLink, Outlet, useMatch, useNavigate } from "react-router-dom";
import { useAuth } from "../../state/auth";
import { queueService } from "../../lib/queue";
import { ImpersonationBanner, NotificationBell } from "../../components/Shared";
import { Button, useConfirm } from "../../components/ui";

const NAV = [
  { to: "randomisation", label: "Team Randomisation" },
  { to: "questions", label: "Question Management" },
  { to: "controls", label: "Debate Controls" },
];

export default function TeacherLayout() {
  const { profile, signOut, impersonating } = useAuth();
  const match = useMatch("/t/d/:debateId/*");
  const nav = useNavigate();
  const [confirm, dialog] = useConfirm();
  const base = match ? `/t/d/${match.params.debateId}` : null;

  async function leave() {
    if (queueService.pending.length > 0 && !(await confirm({
      title: "Sign out with unsynced changes?", danger: true, confirmLabel: "Sign out and discard",
      body: `${queueService.pending.length} change(s) have not reached the server yet and will be lost.`,
    }))) return;
    await signOut();
    nav("/login");
  }

  return (
    <div className="min-h-screen">
      {dialog}
      <ImpersonationBanner />
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-white px-3 py-2 sm:px-5">
        <div className="flex items-center gap-4">
          <Link to="/t" className="font-semibold">Debates</Link>
          <Link to="/t/profile" className="text-sm text-muted hover:text-ink">Profile</Link>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <span className="hidden text-sm text-muted sm:inline">{profile?.full_name}</span>
          {!impersonating && <Button variant="secondary" onClick={() => void leave()}>Sign out</Button>}
        </div>
      </header>
      <div className="mx-auto flex max-w-7xl gap-6 px-3 py-4 sm:px-5">
        {base && (
          <aside className="hidden w-56 shrink-0 md:block" aria-label="Debate navigation">
            <nav className="sticky top-16 flex flex-col gap-1">
              <Link to="/t" className="mb-2 text-sm text-muted hover:text-ink">← All debates</Link>
              {NAV.map((n) => (
                <NavLink key={n.to} to={`${base}/${n.to}`}
                  className={({ isActive }) => `rounded-md px-3 py-2 text-sm font-medium ${isActive ? "bg-accent text-white" : "text-ink hover:bg-black/5"}`}>
                  {n.label}
                </NavLink>
              ))}
            </nav>
          </aside>
        )}
        <main className="min-w-0 flex-1">
          {base && (
            <nav className="-mx-3 mb-3 flex gap-1 overflow-x-auto px-3 md:hidden" aria-label="Debate navigation">
              <Link to="/t" className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-muted">← All</Link>
              {NAV.map((n) => (
                <NavLink key={n.to} to={`${base}/${n.to}`}
                  className={({ isActive }) => `whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium ${isActive ? "bg-accent text-white" : "bg-black/5"}`}>
                  {n.label}
                </NavLink>
              ))}
            </nav>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
