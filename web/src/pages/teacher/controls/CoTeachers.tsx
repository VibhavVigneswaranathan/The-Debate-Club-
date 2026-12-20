import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { useAction } from "../../../hooks/useAction";
import { Banner, Button, Card, Empty, Select, useConfirm } from "../../../components/ui";
import type { PermKey } from "../../../lib/types";
import { useDebate } from "../context";

const PERMS: { key: PermKey; label: string }[] = [
  { key: "can_edit_debate", label: "Edit debate & stages" }, { key: "can_manage_teams", label: "Teams" }, { key: "can_manage_students", label: "Students & links" },
  { key: "can_manage_schedule", label: "Schedule" }, { key: "can_manage_rounds", label: "Rounds" }, { key: "can_control_timers", label: "Timers" },
  { key: "can_manage_questions", label: "Questions" }, { key: "can_score", label: "Scoring" }, { key: "can_publish_results", label: "Publish results" },
];

export default function CoTeachers() {
  const d = useDebate();
  const { busy, run } = useAction();
  const [confirm, dialog] = useConfirm();
  const [directory, setDirectory] = useState<{ id: string; full_name: string }[]>([]);
  const [add, setAdd] = useState("");
  const [newPrimary, setNewPrimary] = useState("");
  useEffect(() => { void supabase.from("teacher_directory").select("id,full_name").then(({ data }) => setDirectory((data ?? []) as { id: string; full_name: string }[])); }, []);
  const name = (id: string) => directory.find((t) => t.id === id)?.full_name ?? "Teacher";
  const perms = d.data.permissions;
  const eligible = directory.filter((t) => t.id !== d.data.debate!.primary_teacher_id && !perms.some((p) => p.teacher_id === t.id));

  const setPerm = (teacher: string, patch: Record<string, boolean>) => run(`p-${teacher}`, async () => {
    const { error } = await supabase.rpc("set_teacher_permissions", { p_debate: d.debateId, p_teacher: teacher, p_perms: patch });
    if (error) throw error;
    await d.state.reloadKeys(["permissions"]);
  });

  return (
    <div className="space-y-4">
      {dialog}
      <Card title="Primary teacher">
        <p className="text-sm">{name(d.data.debate!.primary_teacher_id)} {d.isPrimary && <span className="text-muted">(you)</span>}</p>
        <p className="mt-1 text-xs text-muted">The primary teacher controls what other teachers can do on this debate.</p>
      </Card>
      <Card title="Co-teachers">
        {perms.length === 0 ? <Empty>No other teachers have access.</Empty> : (
          <ul className="divide-y divide-line">
            {perms.map((p) => (
              <li key={p.teacher_id} className="space-y-2 py-3">
                <div className="flex items-center justify-between"><span className="font-medium">{name(p.teacher_id)}</span>
                  {d.isPrimary && <Button variant="ghost" loading={busy === `rm-${p.teacher_id}`} onClick={() => void run(`rm-${p.teacher_id}`, async () => { const { error } = await supabase.rpc("remove_debate_teacher", { p_debate: d.debateId, p_teacher: p.teacher_id }); if (error) throw error; await d.state.reloadKeys(["permissions"]); }, "Teacher removed from this debate")}>Remove</Button>}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {PERMS.map((x) => (
                    <label key={x.key} className="inline-flex items-center gap-1.5 text-sm">
                      <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={p[x.key]} disabled={!d.isPrimary || busy === `p-${p.teacher_id}` || !d.online}
                        onChange={(e) => void setPerm(p.teacher_id, { [x.key]: e.target.checked })} />{x.label}
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        {d.isPrimary ? (
          <div className="mt-4 flex flex-wrap gap-2 rounded-md bg-paper p-3">
            <Select className="min-w-48 flex-1" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Teacher to add"><option value="">Add a teacher…</option>{eligible.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</Select>
            <Button disabled={!add || !d.online} loading={busy === `p-${add}`} onClick={async () => { if (await setPerm(add, {})) setAdd(""); }}>Add with view-only access</Button>
          </div>
        ) : <div className="mt-3"><Banner>Only the primary teacher can change permissions.</Banner></div>}
      </Card>
      {d.isPrimary && !d.closed && (
        <Card title="Transfer ownership">
          <p className="mb-2 text-sm text-muted">The new primary teacher takes over permission control. You stay on the debate with full permissions.</p>
          <div className="flex flex-wrap gap-2">
            <Select className="min-w-48 flex-1" value={newPrimary} onChange={(e) => setNewPrimary(e.target.value)} aria-label="New primary teacher">
              <option value="">Choose a teacher…</option>{directory.filter((t) => t.id !== d.userId).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</Select>
            <Button variant="danger" disabled={!newPrimary || !d.online} loading={busy === "transfer"}
              onClick={async () => { if (await confirm({ title: `Transfer to ${name(newPrimary)}?`, body: "You will no longer control other teachers' permissions.", confirmLabel: "Transfer", danger: true }))
                void run("transfer", async () => { const { error } = await supabase.rpc("transfer_debate_ownership", { p_debate: d.debateId, p_new_primary: newPrimary, p_expected_version: d.data.debate!.version }); if (error) throw error; setNewPrimary(""); await d.state.reload(); }, "Ownership transferred"); }}>Transfer</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
