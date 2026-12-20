import { useState } from "react";
import { Badge, Button, Card, Empty, Input, Select, useConfirm } from "../../../components/ui";
import { fromLocalInput, fmtDuration, KIND_LABEL, toLocalInput } from "../../../lib/format";
import type { Round, RoundKind } from "../../../lib/types";
import { useDebate } from "../context";

const KINDS: RoundKind[] = ["opening", "rebuttal", "free_fire", "cross_questioning", "closing", "research", "break"];

export default function RoundsSchedule() {
  const d = useDebate();
  const [confirm, dialog] = useConfirm();
  const { rounds, teams, schedules } = d.view;
  const canRounds = d.can("can_manage_rounds") && !d.closed;
  const canSched = d.can("can_manage_schedule") && !d.closed;
  const [nr, setNr] = useState({ kind: "opening" as RoundKind, title: "", minutes: 4, team: "" });
  const [ns, setNs] = useState({ title: "", start: "", end: "", round: "" });
  const disabledKind = (k: RoundKind) => (k === "free_fire" && !d.debate.free_fire_enabled) || (k === "cross_questioning" && !d.debate.cross_questioning_enabled);

  const addRound = async () => {
    await d.insert("rounds", {
      position: (rounds.at(-1)?.position ?? 0) + 1, kind: nr.kind, title: nr.title.trim() || KIND_LABEL[nr.kind],
      duration_seconds: Math.round(nr.minutes * 60), team_id: nr.team || null,
      max_questions_per_team: nr.kind === "cross_questioning" ? d.debate.max_cross_questions_per_team : null,
    });
    setNr({ ...nr, title: "" });
  };
  const swap = async (a: Round, b: Round) => {
    await d.update("rounds", a.id, { position: b.position });
    await d.update("rounds", b.id, { position: a.position });
  };
  const setKind = (r: Round, kind: RoundKind) =>
    d.update("rounds", r.id, { kind, max_questions_per_team: kind === "cross_questioning" ? d.debate.max_cross_questions_per_team : null });
  const addSchedule = async () => {
    await d.insert("schedules", { title: ns.title.trim(), starts_at: fromLocalInput(ns.start), ends_at: fromLocalInput(ns.end), round_id: ns.round || null });
    setNs({ title: "", start: "", end: "", round: "" });
  };

  return (
    <div className="space-y-4">
      {dialog}
      <Card title="Rounds">
        {rounds.length === 0 ? <Empty>No rounds yet. Add the first round below.</Empty> : (
          <ul className="divide-y divide-line">
            {rounds.map((r, i) => (
              <li key={r.id} className="grid gap-2 py-3 md:grid-cols-[2rem_1fr_11rem_6rem_9rem_auto] md:items-center">
                <span className="font-mono text-sm text-muted">{i + 1}</span>
                <Input defaultValue={r.title} disabled={!canRounds} aria-label="Round title" key={`${r.id}-${r.title}`}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.title) void d.update("rounds", r.id, { title: v }); }} />
                <Select value={r.kind} disabled={!canRounds} aria-label="Round type" onChange={(e) => void setKind(r, e.target.value as RoundKind)}>
                  {KINDS.map((k) => <option key={k} value={k} disabled={disabledKind(k) && k !== r.kind}>{KIND_LABEL[k]}</option>)}
                </Select>
                <Input type="number" min={0.5} step={0.5} defaultValue={r.duration_seconds / 60} disabled={!canRounds} aria-label="Minutes" key={`${r.id}-${r.duration_seconds}`}
                  onBlur={(e) => { const s = Math.round(Number(e.target.value) * 60); if (s >= 10 && s !== r.duration_seconds) void d.update("rounds", r.id, { duration_seconds: s }); }} />
                <Select value={r.team_id ?? ""} disabled={!canRounds} aria-label="Speaking team" onChange={(e) => void d.update("rounds", r.id, { team_id: e.target.value || null })}>
                  <option value="">Any team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
                <div className="flex items-center gap-1">
                  {r.kind === "cross_questioning" && <Badge>Max {r.max_questions_per_team ?? "–"} q/team</Badge>}
                  <Button variant="ghost" aria-label="Move up" disabled={!canRounds || i === 0} onClick={() => void swap(r, rounds[i - 1])}>↑</Button>
                  <Button variant="ghost" aria-label="Move down" disabled={!canRounds || i === rounds.length - 1} onClick={() => void swap(r, rounds[i + 1])}>↓</Button>
                  <Button variant="ghost" disabled={!canRounds}
                    onClick={async () => { if (await confirm({ title: `Delete "${r.title}"?`, body: "Its timer and any scores for this round are removed.", confirmLabel: "Delete", danger: true })) void d.remove("rounds", r.id); }}>Delete</Button>
                </div>
                <span className="text-xs text-muted md:col-span-6 md:pl-8">{fmtDuration(r.duration_seconds)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 grid gap-2 rounded-md bg-paper p-3 sm:grid-cols-[11rem_1fr_6rem_9rem_auto]">
          <Select value={nr.kind} disabled={!canRounds} onChange={(e) => setNr({ ...nr, kind: e.target.value as RoundKind })} aria-label="New round type">
            {KINDS.map((k) => <option key={k} value={k} disabled={disabledKind(k)}>{KIND_LABEL[k]}{disabledKind(k) ? " (not enabled)" : ""}</option>)}
          </Select>
          <Input placeholder="Title (optional)" value={nr.title} disabled={!canRounds} onChange={(e) => setNr({ ...nr, title: e.target.value })} />
          <Input type="number" min={0.5} step={0.5} value={nr.minutes} disabled={!canRounds} aria-label="Minutes" onChange={(e) => setNr({ ...nr, minutes: Number(e.target.value) })} />
          <Select value={nr.team} disabled={!canRounds} aria-label="Speaking team" onChange={(e) => setNr({ ...nr, team: e.target.value })}><option value="">Any team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          <Button disabled={!canRounds || nr.minutes < 1 / 6} onClick={() => void addRound()}>Add round</Button>
        </div>
        <p className="mt-2 text-xs text-muted">Minutes per round. Free Fire and cross-questioning rounds are available when enabled in Overview; cross-questioning rounds inherit the debate's per-team question limit.</p>
      </Card>

      <Card title="Schedule">
        {schedules.length === 0 ? <Empty>Nothing scheduled.</Empty> : (
          <ul className="divide-y divide-line">
            {schedules.map((s) => (
              <li key={s.id} className="grid gap-2 py-2 sm:grid-cols-[1fr_12rem_12rem_auto] sm:items-center">
                <span className="font-medium">{s.title}{s.round_id && <span className="ml-2 text-xs text-muted">{rounds.find((r) => r.id === s.round_id)?.title}</span>}</span>
                <Input type="datetime-local" defaultValue={toLocalInput(s.starts_at)} disabled={!canSched} aria-label="Starts" key={`${s.id}-${s.starts_at}`}
                  onBlur={(e) => { if (e.target.value && fromLocalInput(e.target.value) !== s.starts_at) void d.update("schedules", s.id, { starts_at: fromLocalInput(e.target.value) }); }} />
                <Input type="datetime-local" defaultValue={toLocalInput(s.ends_at)} disabled={!canSched} aria-label="Ends" key={`${s.id}-${s.ends_at}`}
                  onBlur={(e) => { if (e.target.value && fromLocalInput(e.target.value) !== s.ends_at) void d.update("schedules", s.id, { ends_at: fromLocalInput(e.target.value) }); }} />
                <Button variant="ghost" disabled={!canSched} onClick={() => void d.remove("schedules", s.id)}>Delete</Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 grid gap-2 rounded-md bg-paper p-3 sm:grid-cols-[1fr_12rem_12rem_9rem_auto]">
          <Input placeholder="What's happening" value={ns.title} disabled={!canSched} onChange={(e) => setNs({ ...ns, title: e.target.value })} />
          <Input type="datetime-local" value={ns.start} disabled={!canSched} aria-label="Starts" onChange={(e) => setNs({ ...ns, start: e.target.value })} />
          <Input type="datetime-local" value={ns.end} disabled={!canSched} aria-label="Ends" onChange={(e) => setNs({ ...ns, end: e.target.value })} />
          <Select value={ns.round} disabled={!canSched} aria-label="Round" onChange={(e) => setNs({ ...ns, round: e.target.value })}><option value="">No round</option>{rounds.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</Select>
          <Button disabled={!canSched || !ns.title.trim() || !ns.start || !ns.end || ns.end <= ns.start} onClick={() => void addSchedule()}>Add</Button>
        </div>
        <p className="mt-2 text-xs text-muted">Items can't overlap. If a change is rejected by the server you'll see why.</p>
      </Card>
    </div>
  );
}
