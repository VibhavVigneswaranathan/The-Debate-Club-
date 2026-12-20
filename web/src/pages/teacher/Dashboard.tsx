import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { humanError } from "../../lib/errors";
import { useAuth } from "../../state/auth";
import { useAction } from "../../hooks/useAction";
import { useOnline } from "../../hooks/useOnline";
import { idbGet, idbSet } from "../../lib/idb";
import { SUBJECTS, SUBJECT_ACCENT, SUBJECT_LABEL } from "../../lib/theme";
import type { Debate, Subject } from "../../lib/types";
import { Banner, Button, Card, Empty, Field, FullPageSpinner, Input, Modal, Select, Textarea, Toggle } from "../../components/ui";
import { StateBadge } from "../../components/Shared";
import { fmtDateTime } from "../../lib/format";

export default function TeacherDashboard() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const online = useOnline();
  const { busy, run } = useAction();
  const [debates, setDebates] = useState<Debate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [creating, setCreating] = useState(false);

  const cacheKey = `debates:${profile?.id}`;
  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from("debates").select("*").order("created_at", { ascending: false });
    if (err) {
      const cached = await idbGet<Debate[]>("cache", cacheKey);
      if (cached) { setDebates(cached); setStale(true); } else setError(humanError(err));
      return;
    }
    setDebates(data as Debate[]); setStale(false); setError(null);
    void idbSet("cache", cacheKey, data);
  }, [cacheKey]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (online) void load(); }, [online, load]);

  if (error) return <Banner kind="error">{error}</Banner>;
  if (!debates) return <FullPageSpinner />;
  const active = debates.filter((d) => !d.deleted_at);
  const deleted = debates.filter((d) => d.deleted_at && d.primary_teacher_id === profile?.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Your debates</h1>
        <Button onClick={() => setCreating(true)} disabled={!online}>New debate</Button>
      </div>
      {stale && <Banner kind="warn">You're offline. Showing your saved list.</Banner>}
      {active.length === 0 ? <Empty>No debates yet. Create one to get started.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((d) => (
            <Link key={d.id} to={`/t/d/${d.id}/controls`} className="block overflow-hidden rounded-lg border border-line bg-white transition hover:shadow-md">
              <div className="h-1.5" style={{ background: d.subject ? SUBJECT_ACCENT[d.subject] : "#c9c5bd" }} />
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{d.title}</h2><StateBadge state={d.state} /></div>
                {d.motion && <p className="line-clamp-2 text-sm text-muted">{d.motion}</p>}
                <p className="text-xs text-muted">{d.subject ? SUBJECT_LABEL[d.subject] : "No subject"} · {d.primary_teacher_id === profile?.id ? "You own this" : "Shared with you"} · {fmtDateTime(d.created_at)}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
      {deleted.length > 0 && (
        <Card title="Deleted debates">
          <ul className="divide-y divide-line">
            {deleted.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 py-2"><span>{d.title}</span>
                <Button variant="secondary" loading={busy === d.id} onClick={() => void run(d.id, async () => { const { error: e } = await supabase.rpc("restore_debate", { p_debate: d.id }); if (e) throw e; await load(); }, "Debate restored. Issue new student links.")}>Restore</Button></li>
            ))}
          </ul>
        </Card>
      )}
      {creating && profile && <CreateDebate teacherId={profile.id} onClose={() => setCreating(false)} onCreated={(id) => nav(`/t/d/${id}/controls`)} />}
    </div>
  );
}

function CreateDebate({ teacherId, onClose, onCreated }: { teacherId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ title: "", motion: "", subject: "" as Subject | "", free_fire: false, cross: false, max_q: 3 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    await run("c", async () => {
      const { data, error } = await supabase.from("debates").insert({
        title: f.title.trim(), motion: f.motion.trim(), subject: f.subject || null, primary_teacher_id: teacherId,
        free_fire_enabled: f.free_fire, cross_questioning_enabled: f.cross, max_cross_questions_per_team: f.cross ? f.max_q : null,
      }).select("id").single();
      if (error) throw error;
      onCreated(data.id as string);
    }, "Debate created");
  }
  return (
    <Modal title="New debate" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Title"><Input required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Motion"><Textarea rows={2} maxLength={1000} value={f.motion} onChange={(e) => setF({ ...f, motion: e.target.value })} /></Field>
        <Field label="Subject" hint="Sets the debate's colour for teachers and students.">
          <Select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value as Subject | "" })}>
            <option value="">No subject</option>{SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_LABEL[s]}</option>)}
          </Select>
        </Field>
        <div className="space-y-2"><Toggle label="Allow a Free Fire round" checked={f.free_fire} onChange={(v) => setF({ ...f, free_fire: v })} />
          <Toggle label="Allow cross-questioning rounds" checked={f.cross} onChange={(v) => setF({ ...f, cross: v })} /></div>
        {f.cross && <Field label="Maximum questions per team in a cross-questioning round"><Input type="number" min={1} max={50} value={f.max_q} onChange={(e) => setF({ ...f, max_q: Number(e.target.value) })} /></Field>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy === "c"}>Create</Button></div>
      </form>
      <p className="mt-3 text-xs text-muted">You become the primary teacher: you control other teachers' permissions.</p>
    </Modal>
  );
}
