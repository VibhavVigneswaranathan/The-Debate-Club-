import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../../lib/supabase";
import { useAction } from "../../../hooks/useAction";
import { Banner, Button, Card, Field, Input, Select, Textarea, Toggle, useConfirm } from "../../../components/ui";
import { SUBJECTS, SUBJECT_LABEL } from "../../../lib/theme";
import type { DebateState, Subject } from "../../../lib/types";
import { useDebate } from "../context";

const NEXT: Record<DebateState, { to: DebateState; label: string; danger?: boolean; confirm?: string }[]> = {
  draft: [{ to: "scheduled", label: "Mark as scheduled" }],
  scheduled: [{ to: "research", label: "Open research phase" }, { to: "live", label: "Start debate" }, { to: "draft", label: "Back to draft" }],
  research: [{ to: "live", label: "Start debate" }, { to: "scheduled", label: "Close research" }],
  live: [{ to: "scoring", label: "Finish debating and start scoring" }, { to: "research", label: "Back to research" }],
  scoring: [{ to: "ended", label: "End debate", danger: true, confirm: "Ending the debate locks its structure and immediately withdraws every student's access. Publish results first if students should see them." }, { to: "live", label: "Back to live" }],
  ended: [],
};

export default function Overview() {
  const d = useDebate();
  const nav = useNavigate();
  const { busy, run } = useAction();
  const [confirm, dialog] = useConfirm();
  const dbt = d.data.debate!;
  const [f, setF] = useState({
    title: dbt.title, motion: dbt.motion, description: dbt.description, subject: (dbt.subject ?? "") as Subject | "",
    free: dbt.free_fire_enabled, cross: dbt.cross_questioning_enabled, maxq: dbt.max_cross_questions_per_team ?? 3, grace: dbt.student_grace_minutes,
  });
  const canEdit = d.can("can_edit_debate") && !d.closed && d.online;

  const save = () => run("save", async () => {
    const { data, error } = await supabase.from("debates").update({
      title: f.title.trim(), motion: f.motion.trim(), description: f.description, subject: f.subject || null,
      free_fire_enabled: f.free, cross_questioning_enabled: f.cross, max_cross_questions_per_team: f.cross ? f.maxq : null,
      student_grace_minutes: f.grace, version: dbt.version + 1,
    }).eq("id", dbt.id).eq("version", dbt.version).select("id");
    if (error) throw error;
    if (!data?.length) { await d.state.reload(); throw new Error("version_conflict"); }
    await d.state.reload();
  }, "Debate details saved");

  const move = async (n: (typeof NEXT)[DebateState][number]) => {
    if (n.confirm && !(await confirm({ title: n.label, body: n.confirm, confirmLabel: n.label, danger: n.danger }))) return;
    void run(`s-${n.to}`, async () => {
      const { error } = await supabase.rpc("set_debate_state", { p_debate: dbt.id, p_state: n.to, p_expected_version: dbt.version });
      if (error) throw error;
      await d.state.reload();
    }, `Debate is now ${n.to}`);
  };

  const del = async () => {
    if (!(await confirm({ title: "Delete this debate?", body: "It disappears for every teacher and all student links stop working. You can restore it from your dashboard.", confirmLabel: "Delete", danger: true }))) return;
    void run("del", async () => {
      const { error } = await supabase.rpc("delete_debate", { p_debate: dbt.id, p_expected_version: dbt.version });
      if (error) throw error;
      nav("/t");
    }, "Debate deleted");
  };

  return (
    <div className="space-y-4">
      {dialog}
      <Card title="Debate stages">
        <p className="mb-3 text-sm text-muted">
          Research opens the Research Portal for students. Live enables timers. Scoring lets you finalise and publish results. Ending removes student access.
        </p>
        {!d.can("can_edit_debate") && <Banner>You need the "edit debate" permission to change stages.</Banner>}
        <div className="flex flex-wrap gap-2">
          {NEXT[dbt.state].map((n) => (
            <Button key={n.to} variant={n.danger ? "danger" : n.to === "live" || n.to === "research" ? "primary" : "secondary"}
              disabled={!d.can("can_edit_debate") || !d.online || !!dbt.deleted_at} loading={busy === `s-${n.to}`} onClick={() => void move(n)}>{n.label}</Button>
          ))}
          {NEXT[dbt.state].length === 0 && <p className="text-sm text-muted">This debate has ended.</p>}
        </div>
      </Card>

      <Card title="Details">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title"><Input value={f.title} maxLength={200} disabled={!canEdit} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Subject (sets the colour)"><Select value={f.subject} disabled={!canEdit} onChange={(e) => setF({ ...f, subject: e.target.value as Subject | "" })}>
            <option value="">No subject</option>{SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_LABEL[s]}</option>)}</Select></Field>
          <div className="sm:col-span-2"><Field label="Motion"><Textarea rows={2} maxLength={1000} disabled={!canEdit} value={f.motion} onChange={(e) => setF({ ...f, motion: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Notes for teachers and students"><Textarea rows={3} maxLength={5000} disabled={!canEdit} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
          <div className="space-y-2"><Toggle label="Allow a Free Fire round" checked={f.free} disabled={!canEdit} onChange={(v) => setF({ ...f, free: v })} />
            <Toggle label="Allow cross-questioning rounds" checked={f.cross} disabled={!canEdit} onChange={(v) => setF({ ...f, cross: v })} /></div>
          <div className="grid grid-cols-2 gap-3">
            {f.cross && <Field label="Max questions per team"><Input type="number" min={1} max={50} disabled={!canEdit} value={f.maxq} onChange={(e) => setF({ ...f, maxq: Number(e.target.value) })} /></Field>}
            <Field label="Student access after end (minutes)" hint="0 = ends immediately"><Input type="number" min={0} max={240} disabled={!canEdit} value={f.grace} onChange={(e) => setF({ ...f, grace: Number(e.target.value) })} /></Field>
          </div>
        </div>
        <Button className="mt-3" disabled={!canEdit} loading={busy === "save"} onClick={() => void save()}>Save details</Button>
        {!d.online && <p className="mt-2 text-xs text-muted">Detail changes need a connection.</p>}
      </Card>

      {d.isPrimary && !dbt.deleted_at && (
        <Card title="Danger zone"><Button variant="danger" loading={busy === "del"} disabled={!d.online} onClick={() => void del()}>Delete debate</Button></Card>
      )}
    </div>
  );
}
