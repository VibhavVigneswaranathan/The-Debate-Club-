import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { supabase } from "../lib/supabase";
import { humanError } from "../lib/errors";
import { useAuth } from "../state/auth";
import { Banner, Button, Card, Field, Input } from "../components/ui";

export function Forgot() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await api.recover(email); setDone(true); } catch (err) { setError(humanError(err)); } finally { setBusy(false); }
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-2xl font-semibold">Reset your password</h1>
      <Card>
        {done ? (
          <Banner kind="success">If that email belongs to an active account, a reset link is on its way. Check your inbox.</Banner>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {error && <Banner kind="error">{error}</Banner>}
            <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
          </form>
        )}
      </Card>
      <p className="text-center text-sm"><Link to="/login" className="text-accent underline">Back to sign in</Link></p>
    </main>
  );
}

export function ResetPassword() {
  const { session, recovering, loading } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 12) return setError("Use at least 12 characters, with upper and lower case letters, digits and a symbol.");
    if (pw !== pw2) return setError("The two passwords don't match.");
    setBusy(true); setError(null);
    const { error: err } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (err) return setError(err.message);
    setDone(true);
    window.setTimeout(() => nav("/", { replace: true }), 1500);
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <Card>
        {loading ? null : !session || !recovering ? (
          <Banner kind="warn">This page works from the link in your reset email. <Link to="/forgot" className="underline">Request a new link</Link>.</Banner>
        ) : done ? (
          <Banner kind="success">Password updated. Taking you to your dashboard…</Banner>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {error && <Banner kind="error">{error}</Banner>}
            <Field label="New password" hint="At least 12 characters: upper and lower case, a digit and a symbol."><Input type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <Field label="Confirm new password"><Input type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            <Button type="submit" className="w-full" loading={busy}>Update password</Button>
          </form>
        )}
      </Card>
    </main>
  );
}
