import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { api } from "../lib/api";
import { idbClearAll } from "../lib/idb";
import { queueService } from "../lib/queue";
import type { Profile, Role, StudentIdentity } from "../lib/types";

const STUDENT_KEY = "debate.student";
const MANAGER_KEY = "debate.mgr_session";

interface AuthCtx {
  loading: boolean;
  session: Session | null;
  role: Role | null;
  profile: Profile | null;
  student: StudentIdentity | null;
  impersonating: boolean;
  recovering: boolean;
  saveStudent: (s: StudentIdentity) => void;
  signOut: () => Promise<void>;
  startImpersonation: (teacherId: string) => Promise<void>;
  stopImpersonation: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = (): AuthCtx => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
};

function readStudent(userId: string): StudentIdentity | null {
  try {
    const s = JSON.parse(localStorage.getItem(STUDENT_KEY) ?? "null") as StudentIdentity | null;
    return s && s.user_id === userId ? s : null;
  } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [student, setStudent] = useState<StudentIdentity | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [resolving, setResolving] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const [impersonating, setImpersonating] = useState(() => sessionStorage.getItem(MANAGER_KEY) !== null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setSessionReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      setSession(s); // no supabase calls inside this callback
      setSessionReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  const isAnon = session?.user.is_anonymous === true;

  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    (async () => {
      if (!userId) { setProfile(null); setStudent(null); setRole(null); setResolving(false); return; }
      if (isAnon) {
        const s = readStudent(userId);
        if (!cancelled) { setProfile(null); setStudent(s); setRole(s ? "student" : null); setResolving(false); }
        return;
      }
      const { data } = await supabase.from("profiles").select("id,role,full_name,email,is_active").eq("id", userId).maybeSingle();
      if (cancelled) return;
      if (!data || !data.is_active) { await supabase.auth.signOut(); setRole(null); setProfile(null); setResolving(false); return; }
      setProfile(data as Profile);
      setStudent(null);
      setRole((data as Profile).role);
      setResolving(false);
      void queueService.init(userId);
    })();
    return () => { cancelled = true; };
  }, [sessionReady, userId, isAnon]);

  const saveStudent = useCallback((s: StudentIdentity) => {
    localStorage.setItem(STUDENT_KEY, JSON.stringify(s));
    setStudent(s);
    setRole("student");
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    await idbClearAll();
    localStorage.removeItem(STUDENT_KEY);
    sessionStorage.removeItem(MANAGER_KEY);
    setImpersonating(false);
  }, []);

  const startImpersonation = useCallback(async (teacherId: string) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("not signed in");
    const res = await api.impersonate(teacherId);
    sessionStorage.setItem(MANAGER_KEY, JSON.stringify({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }));
    const { error } = await supabase.auth.setSession(res.session);
    if (error) { sessionStorage.removeItem(MANAGER_KEY); throw error; }
    setImpersonating(true);
  }, []);

  const stopImpersonation = useCallback(async () => {
    const saved = sessionStorage.getItem(MANAGER_KEY);
    sessionStorage.removeItem(MANAGER_KEY);
    setImpersonating(false);
    if (!saved) { await supabase.auth.signOut(); return; }
    const { error } = await supabase.auth.setSession(JSON.parse(saved));
    if (error) await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    loading: !sessionReady || resolving, session, role, profile, student, impersonating, recovering,
    saveStudent, signOut, startImpersonation, stopImpersonation,
  }), [sessionReady, resolving, session, role, profile, student, impersonating, recovering, saveStudent, signOut, startImpersonation, stopImpersonation]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
