import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { api } from "../../lib/api";
import { useAction } from "../../hooks/useAction";
import { Badge, Banner, Button, Card, Empty, Field, Input, Select, Textarea, useConfirm } from "../../components/ui";
import { useDebate } from "./context";

export default function Randomisation() {
  const d = useDebate();
  const { busy, run } = useAction();
  const [confirm, dialog] = useConfirm();
  const [teamName, setTeamName] = useState("");
  const [side, setSide] = useState("");
  const [names, setNames] = useState("");
  const [preview, setPreview] = useState<{ method: "ai" | "csprng_fallback"; provider: string | null; assignment: Record<string, string> } | null>(null);

  const { teams, students } = d.view;
  const canTeams = d.can("can_manage_teams") && !d.closed;
  const canStudents = d.can("can_manage_students") && !d.closed;
  const teamName_ = (id: string | null) => teams.find((t) => t.id === id)?.name ?? "Unassigned";

  const addTeam = () => run("team", async () => {
    await d.insert("teams", { name: teamName.trim(), side: side || null });
    setTeamName("");
  });
  const addStudents = () => run("students", async () => {
    const list = names.split("\n").map((n) => n.trim()).filter(Boolean);
    if (list.length === 0) return;
    const { error } = await supabase.from("students").insert(list.map((display_name) => ({ debate_id: d.debateId, display_name })));
    if (error) throw error;
    setNames("");
    await d.state.reloadKeys(["students"]);
  }, "Students added");

  const randomise = () => run("rand", async () => {
    if (!d.online) throw new Error("Randomising needs a connection.");
    setPreview(await api.randomise(d.debateId));
  });
  const apply = () => run("apply", async () => {
    if (!preview) return;
    const { error } = await supabase.rpc("apply_team_assignment", { p_debate: d.debateId, p_assignments: preview.assignment });
    if (error) throw error;
    setPreview(null);
    await d.state.reloadKeys(["students"]);
  }, "Teams assigned. Students see their team straight away.");

  const moveStudent = (id: string, teamId: string) => run(`mv-${id}`, async () => {
    const s = d.data.students.find((x) => x.id === id);
    if (!s) return;
    const { error } = await supabase.from("students").update({ team_id: teamId || null, version: s.version + 1 }).eq("id", id).eq("version", s.version);
    if (error) throw error;
    await d.state.reloadKeys(["students"]);
  });
  const removeStudent = async (id: string, name: string) => {
    if (await confirm({ title: `Remove ${name}?`, body: "Their access link stops working immediately and they cannot be reinstated.", confirmLabel: "Remove", danger: true }))
      void run(`rm-${id}`, async () => { const { error } = await supabase.rpc("remove_student", { p_student: id }); if (error) throw error; await d.state.reloadKeys(["students"]); }, "Student removed");
  };

  return (
    <div className="space-y-4">
      {dialog}
      <h2 className="text-lg font-semibold">Team Randomisation</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Teams">
          {teams.length === 0 ? <Empty>No teams yet.</Empty> : (
            <ul className="mb-3 divide-y divide-line">
              {teams.map((t) => (
                <li key={t.id} className="flex items-center gap-2 py-2">
                  <Input defaultValue={t.name} disabled={!canTeams} aria-label="Team name" className="flex-1"
                    onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.name) void d.update("teams", t.id, { name: v }); }} />
                  <Select value={t.side ?? ""} disabled={!canTeams} aria-label="Side" className="w-36" onChange={(e) => void d.update("teams", t.id, { side: e.target.value || null })}>
                    <option value="">No side</option><option value="proposition">Proposition</option><option value="opposition">Opposition</option>
                  </Select>
                  <Button variant="ghost" disabled={!canTeams} aria-label={`Delete ${t.name}`}
                    onClick={async () => { if (await confirm({ title: `Delete ${t.name}?`, body: "Members become unassigned and any scores for this team are removed.", confirmLabel: "Delete", danger: true })) void d.remove("teams", t.id); }}>Delete</Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Input className="min-w-0 flex-1" placeholder="New team name" value={teamName} onChange={(e) => setTeamName(e.target.value)} disabled={!canTeams} />
            <Select className="w-36" value={side} onChange={(e) => setSide(e.target.value)} disabled={!canTeams}><option value="">No side</option><option value="proposition">Proposition</option><option value="opposition">Opposition</option></Select>
            <Button disabled={!canTeams || !teamName.trim()} loading={busy === "team"} onClick={() => void addTeam()}>Add team</Button>
          </div>
        </Card>

        <Card title="Students">
          <Field label="Add students" hint="One name per line.">
            <Textarea rows={4} value={names} onChange={(e) => setNames(e.target.value)} disabled={!canStudents || !d.online} />
          </Field>
          <Button className="mt-2" disabled={!canStudents || !d.online || !names.trim()} loading={busy === "students"} onClick={() => void addStudents()}>Add to roster</Button>
          {!d.online && <p className="mt-2 text-xs text-muted">Adding students needs a connection.</p>}
        </Card>
      </div>

      <Card title="Assignment" actions={
        <Button loading={busy === "rand"} disabled={!canTeams || teams.length < 2 || students.length < teams.length} onClick={() => void randomise()}>Randomise with Gemini</Button>}>
        {teams.length < 2 && <Banner>Create at least two teams to randomise.</Banner>}
        {preview && (
          <div className="mb-4 space-y-3 rounded-md border border-accent p-3">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">Proposed teams</strong>
              {preview.method === "ai" ? <Badge tone="good">Suggested by {preview.provider === "openai" ? "ChatGPT" : "Gemini"}</Badge>
                : <Badge tone="warn">Secure shuffle (the AI was unavailable or its answer was unusable)</Badge>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {teams.map((t) => (
                <div key={t.id}><p className="text-sm font-medium">{t.name}</p>
                  <ul className="text-sm text-muted">{students.filter((s) => preview.assignment[s.id] === t.id).map((s) => <li key={s.id}>{s.display_name}</li>)}</ul></div>
              ))}
            </div>
            <div className="flex gap-2"><Button loading={busy === "apply"} onClick={() => void apply()}>Apply these teams</Button>
              <Button variant="secondary" onClick={() => void randomise()} loading={busy === "rand"}>Try again</Button>
              <Button variant="ghost" onClick={() => setPreview(null)}>Discard</Button></div>
          </div>
        )}
        {students.length === 0 ? <Empty>Add students to the roster first.</Empty> : (
          <ul className="divide-y divide-line">
            {students.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">{s.display_name}</span>
                <Select className="w-44" aria-label={`Team for ${s.display_name}`} value={s.team_id ?? ""} disabled={!canTeams} onChange={(e) => void moveStudent(s.id, e.target.value)}>
                  <option value="">Unassigned</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
                <Button variant="ghost" disabled={!canStudents || !d.online} onClick={() => void removeStudent(s.id, s.display_name)}>Remove</Button>
                <span className="sr-only">{teamName_(s.team_id)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
