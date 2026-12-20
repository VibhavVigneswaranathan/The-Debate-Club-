import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { api } from "../../lib/api";
import { humanError } from "../../lib/errors";
import { useAuth } from "../../state/auth";
import { Banner, Button, Card, Spinner } from "../../components/ui";
import { ApiError } from "../../lib/api";

export default function Join() {
  const { loading, role, session, saveStudent } = useAuth();
  const nav = useNavigate();
  const token = useRef<string | null>(null);
  const started = useRef(false);
  const [phase, setPhase] = useState<"working" | "invalid" | "error" | "none" | "staff">("working");
  const [message, setMessage] = useState("");

  // Read the token from the URL fragment once, then remove it from the address bar/history.
  useEffect(() => {
    const m = /^#t=([A-Za-z0-9_-]+)$/.exec(window.location.hash);
    if (m) { token.current = m[1]; window.history.replaceState(null, "", window.location.pathname); }
  }, []);

  async function join() {
    if (!token.current) return;
    setPhase("working");
    try {
      let s = (await supabase.auth.getSession()).data.session;
      if (!s) {
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error || !data.session) throw error ?? new Error("sign-in failed");
        s = data.session;
      }
      const res = await api.joinWithToken(token.current);
      saveStudent({ ...res, user_id: s.user.id });
      token.current = null;
      nav("/s", { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === "invalid_link") setPhase("invalid");
      else { setMessage(humanError(e)); setPhase("error"); }
    }
  }

  useEffect(() => {
    if (loading || started.current) return;
    started.current = true;
    if (role === "student" && !token.current) { nav("/s", { replace: true }); return; }
    if (!token.current) { setPhase("none"); return; }
    if (session && !session.user.is_anonymous) { setPhase("staff"); return; }
    void join();
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-2xl font-semibold">Join your debate</h1>
      <Card>
        {phase === "working" && <p className="flex items-center gap-2 text-sm text-muted"><Spinner /> Checking your link…</p>}
        {phase === "invalid" && <Banner kind="error">This link is invalid, has expired or has been withdrawn. Ask your teacher for a new one.</Banner>}
        {phase === "none" && <Banner>Open the personal link your teacher gave you. It looks like <code>…/join#t=…</code>.</Banner>}
        {phase === "staff" && <Banner kind="warn">You're signed in as a teacher in this browser. Open the student link in a private window or another browser.</Banner>}
        {phase === "error" && <div className="space-y-3"><Banner kind="error">{message}</Banner><Button onClick={() => void join()}>Try again</Button></div>}
      </Card>
    </main>
  );
}
