import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../state/auth";
import { useAction } from "../../hooks/useAction";
import { Banner, Button, Card, Field, Input } from "../../components/ui";

export default function Profile() {
  const { profile, signOut, impersonating } = useAuth();
  const nav = useNavigate();
  const { busy, run } = useAction();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function change(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pw.length < 12) return setMsg("Use at least 12 characters, with upper and lower case letters, a digit and a symbol.");
    if (pw !== pw2) return setMsg("The two passwords don't match.");
    const ok = await run("pw", async () => { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw error; }, "Password updated");
    if (ok) { setPw(""); setPw2(""); }
  }
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">Profile</h1>
      <Card title="Account">
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-muted">Name</dt><dd>{profile?.full_name}</dd>
          <dt className="text-muted">Email</dt><dd>{profile?.email}</dd>
          <dt className="text-muted">Role</dt><dd className="capitalize">{profile?.role}</dd>
        </dl>
        <p className="mt-3 text-xs text-muted">Your name and email are managed by the System Manager.</p>
      </Card>
      <Card title="Change password">
        {impersonating ? <Banner kind="warn">Password changes are disabled while the System Manager is viewing this account.</Banner> : (
          <form onSubmit={change} className="space-y-3">
            {msg && <Banner kind="error">{msg}</Banner>}
            <Field label="New password"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
            <Field label="Confirm new password"><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></Field>
            <Button type="submit" loading={busy === "pw"}>Update password</Button>
          </form>
        )}
      </Card>
      {!impersonating && <Button variant="secondary" onClick={async () => { await signOut(); nav("/login"); }}>Sign out</Button>}
    </div>
  );
}
