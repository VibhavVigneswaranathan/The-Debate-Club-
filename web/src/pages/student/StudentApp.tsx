import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../state/auth";
import { useDebateBundle, useDebateNotifications } from "../../hooks/useDebateBundle";
import { useServerClock } from "../../hooks/useServerClock";
import { useOnline } from "../../hooks/useOnline";
import { accentFor, applyAccent, NEUTRAL_ACCENT } from "../../lib/theme";
import { Banner, Button, FullPageSpinner } from "../../components/ui";
import { ConnectionBar, NotificationBell, StateBadge } from "../../components/Shared";
import { StudentContext, type Teammate } from "./context";

export default function StudentApp() {
  const { student, session, signOut } = useAuth();
  const nav = useNavigate();
  const online = useOnline();
  const clock = useServerClock();
  const state = useDebateBundle(student?.debate_id, "student", session?.access_token);
  useDebateNotifications(state.data);
  const [teammates, setTeammates] = useState<Teammate[]>([]);
  const [ended, setEnded] = useState(false);
  const { data } = state;

  // Connectivity heartbeat: tells the database this student's screen is connected. A "false"
  // answer means the link was withdrawn, the student was removed or the debate ended.
  useEffect(() => {
    if (!online) return;
    let alive = true;
    const beat = async () => {
      const { data: ok, error } = await supabase.rpc("student_heartbeat");
      if (alive && !error && ok === false) setEnded(true);
    };
    void beat();
    const iv = window.setInterval(beat, 20000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [online]);

  useEffect(() => {
    if (!online || ended) return;
    const load = async () => {
      const { data: rows, error } = await supabase.rpc("list_team_presence");
      if (!error) setTeammates((rows ?? []) as Teammate[]);
    };
    void load();
    const iv = window.setInterval(load, 20000);
    return () => window.clearInterval(iv);
  }, [online, ended, data.students]);

  useEffect(() => {
    applyAccent(accentFor(data.debate?.subject));
    return () => applyAccent(NEUTRAL_ACCENT);
  }, [data.debate?.subject]);

  const me = data.students.find((s) => s.id === student?.student_id);
  const team = data.teams.find((t) => t.id === me?.team_id);
  const ctx = useMemo(() => (data.debate ? { data, debate: data.debate, me, team, teammates, serverNow: clock.serverNow, online } : null), [data, me, team, teammates, clock.serverNow, online]);

  const finish = async () => { await signOut(); nav("/join", { replace: true }); };

  if (ended || state.notFound) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
        <Banner>Your access to this debate has ended. Thank you for taking part.</Banner>
        <Button onClick={() => void finish()}>Close</Button>
      </main>
    );
  }
  if (state.loading) return <FullPageSpinner label="Loading your debate" />;
  if (state.error && !data.debate) return <div className="p-4"><Banner kind="error">{state.error}</Banner><Button className="mt-3" onClick={() => void state.reload()}>Retry</Button></div>;
  if (!ctx) return <FullPageSpinner />;

  const researchOpen = data.debate!.state === "research";
  const tab = "whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium";
  return (
    <StudentContext.Provider value={ctx}>
      <div className="min-h-screen">
        <header className="border-b border-line bg-white">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2 sm:px-5">
            <div className="flex min-w-0 items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-full bg-accent" /><h1 className="truncate font-semibold">{data.debate!.title}</h1><StateBadge state={data.debate!.state} /></div>
            <div className="flex items-center gap-1"><NotificationBell /><span className="hidden text-sm text-muted sm:inline">{student?.display_name}</span></div>
          </div>
          <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-3 pb-2 sm:px-5" aria-label="Sections">
            <NavLink end to="/s" className={({ isActive }) => `${tab} ${isActive ? "bg-accent text-white" : "bg-black/5"}`}>Debate Portal</NavLink>
            {researchOpen
              ? <NavLink to="/s/research" className={({ isActive }) => `${tab} ${isActive ? "bg-accent text-white" : "bg-black/5"}`}>Research Portal</NavLink>
              : <span className={`${tab} cursor-not-allowed bg-black/5 text-muted`} title="Opens during the research phase" aria-disabled="true">Research Portal</span>}
            <NavLink to="/s/team" className={({ isActive }) => `${tab} ${isActive ? "bg-accent text-white" : "bg-black/5"}`}>Team Room</NavLink>
          </nav>
        </header>
        <ConnectionBar online={online} connected={state.connected} stale={state.stale} pending={0} />
        <main className="mx-auto max-w-4xl space-y-4 px-3 py-4 sm:px-5"><Outlet /></main>
      </div>
    </StudentContext.Provider>
  );
}
