import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { supabase } from "../lib/supabase";
import { humanError } from "../lib/errors";
import { useAuth } from "../state/auth";
import { Banner, Button, Card, Field, Input } from "../components/ui";

export default function Login() {
  const { role, loading } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && role) return <Navigate to={role === "manager" ? "/manager" : role === "teacher" ? "/t" : "/s"} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(email, password);
      const { error: err } = await supabase.auth.setSession(res.session);
      if (err) throw err;
      nav(res.role === "manager" ? "/manager" : "/t", { replace: true });
    } catch (e2) {
      setError(humanError(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Debate Platform</h1>
        <p className="text-sm text-muted">Teachers and the System Manager sign in here. Students use the link their teacher gave them.</p>
      </div>
      <Card>
        <form onSubmit={submit} className="space-y-3">
          {error && <Banner kind="error">{error}</Banner>}
          <Field label="Email"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Password"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
          <p className="text-center text-sm"><Link to="/forgot" className="text-accent underline">Forgot your password?</Link></p>
        </form>
      </Card>
    </main>
  );
}
