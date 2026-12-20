import { useMemo, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { useAction } from "../../../hooks/useAction";
import { Badge, Banner, Button, Card, Empty, Input, Select } from "../../../components/ui";
import { KIND_LABEL } from "../../../lib/format";
import { useDebate } from "../context";

export default function Scoring() {
  const d = useDebate();
  const { busy, run } = useAction();
  const { rounds, teams, scores } = d.view;
  const state = d.debate.state;
  const scoringOpen = state === "live" || state === "scoring" || state === "ended";
  const canScore = d.can("can_score") && scoringOpen && !d.debate.deleted_at;
  const scoreRounds = rounds.filter((r) => r.kind !== "break" && r.kind !== "research");

  const totals = useMemo(() => Object.fromEntries(teams.map((t) => [t.id, scores.filter((s) => s.team_id === t.id).reduce((a, s) => a + Number(s.points), 0)])), [teams, scores]);

  const setPoints = async (roundId: string, teamId: string, raw: string) => {
    const existing = scores.find((s) => s.round_id === roundId && s.team_id === teamId);
    if (raw.trim() === "") return;
    const points = Number(raw);
    if (!Number.isFinite(points) || points < 0) return;
    if (existing) { if (Number(existing.points) !== points) await d.update("scores", existing.id, { points }); }
    else await d.insert("scores", { round_id: roundId, team_id: teamId, points });
  };

  return (
    <div className="space-y-4">
      {!scoringOpen && <Banner kind="warn">Scores can be entered once the debate is live.</Banner>}
      <Card title="Round scores (per team)">
        <p className="mb-3 text-xs text-muted">Scores are for teams only and are never shown to students. Only the published winner and final scores are.</p>
        {teams.length === 0 || scoreRounds.length === 0 ? <Empty>Add teams and rounds first.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead><tr className="text-left text-muted"><th className="py-2 pr-3">Round</th>{teams.map((t) => <th key={t.id} className="px-2">{t.name}</th>)}</tr></thead>
              <tbody>
                {scoreRounds.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="py-2 pr-3">{r.title}<span className="ml-2 text-xs text-muted">{KIND_LABEL[r.kind]}</span></td>
                    {teams.map((t) => {
                      const s = scores.find((x) => x.round_id === r.id && x.team_id === t.id);
                      return (
                        <td key={t.id} className="px-2 py-1">
                          <Input type="number" min={0} step={0.5} className="w-24" disabled={!canScore} aria-label={`${r.title}, ${t.name}`}
                            defaultValue={s ? Number(s.points) : ""} key={`${r.id}-${t.id}-${s?.version}-${s?.points}`} onBlur={(e) => void setPoints(r.id, t.id, e.target.value)} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-medium"><td className="py-2">Sum of rounds</td>{teams.map((t) => <td key={t.id} className="px-2">{totals[t.id] ?? 0}</td>)}</tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ResultsCard canScore={canScore} totals={totals} busy={busy} run={run} />
    </div>
  );
}

function ResultsCard({ canScore, totals, busy, run }: { canScore: boolean; totals: Record<string, number>; busy: string | null; run: ReturnType<typeof useAction>["run"] }) {
  const d = useDebate();
  const { result, resultScores } = d.data;
  const teams = d.data.teams;
  const initial = () => Object.fromEntries(teams.map((t) => [t.id, String(resultScores.find((r) => r.team_id === t.id)?.final_score ?? "")]));
  const [winner, setWinner] = useState<string>(result?.winner_team_id ?? "");
  const [finals, setFinals] = useState<Record<string, string>>(initial);
  const published = result?.status === "published";
  const canPublish = d.can("can_publish_results") && (d.debate.state === "scoring" || d.debate.state === "ended") && d.online;
  const online = d.online;

  const save = () => run("save-results", async () => {
    let r = result;
    if (!r) {
      const { data, error } = await supabase.from("results").insert({ debate_id: d.debateId, winner_team_id: winner || null }).select().single();
      if (error) throw error;
      r = data as typeof result;
    } else if ((r.winner_team_id ?? "") !== winner) {
      const { data, error } = await supabase.from("results").update({ winner_team_id: winner || null, version: r.version + 1 }).eq("id", r.id).eq("version", r.version).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("version_conflict");
    }
    for (const t of teams) {
      const raw = finals[t.id];
      if (raw === undefined || raw.trim() === "") continue;
      const val = Number(raw);
      const ex = resultScores.find((x) => x.team_id === t.id);
      if (ex) {
        if (Number(ex.final_score) === val) continue;
        const { data, error } = await supabase.from("result_team_scores").update({ final_score: val, version: ex.version + 1 }).eq("result_id", ex.result_id).eq("team_id", t.id).eq("version", ex.version).select("team_id");
        if (error) throw error;
        if (!data?.length) throw new Error("version_conflict");
      } else {
        const { error } = await supabase.from("result_team_scores").insert({ result_id: r!.id, debate_id: d.debateId, team_id: t.id, final_score: val });
        if (error) throw error;
      }
    }
    await d.state.reloadKeys(["result", "resultScores"]);
  }, published ? "Updated. Students already see the new results." : "Results saved as a draft");

  const publish = (on: boolean) => run("publish", async () => {
    const { error } = await supabase.rpc("set_results_published", { p_debate: d.debateId, p_publish: on });
    if (error) throw error;
    await d.state.reloadKeys(["result"]);
  }, on ? "Results published to students" : "Results hidden from students");

  return (
    <Card title="Winner and final scores" actions={result ? (published ? <Badge tone="good">Published</Badge> : <Badge tone="warn">Draft: hidden from students</Badge>) : <Badge>Not started</Badge>}>
      {teams.length === 0 ? <Empty>No teams.</Empty> : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
            <label className="text-sm font-medium">Winner
              <Select className="mt-1" value={winner} disabled={!canScore || !online} onChange={(e) => setWinner(e.target.value)}><option value="">Not decided</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
            </label>
            <div>
              <p className="mb-1 text-sm font-medium">Final score per team</p>
              <div className="flex flex-wrap gap-2">
                {teams.map((t) => (
                  <label key={t.id} className="text-xs text-muted">{t.name}
                    <Input type="number" min={0} step={0.5} className="mt-1 w-28" disabled={!canScore || !online} value={finals[t.id] ?? ""} onChange={(e) => setFinals({ ...finals, [t.id]: e.target.value })} />
                  </label>
                ))}
              </div>
              <button className="mt-1 text-xs text-accent underline" disabled={!canScore} onClick={() => setFinals(Object.fromEntries(teams.map((t) => [t.id, String(totals[t.id] ?? 0)])))}>Fill from the sum of round scores</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!canScore || !online} loading={busy === "save-results"} onClick={() => void save()}>{published ? "Save changes" : "Save draft"}</Button>
            {!published ? <Button variant="secondary" disabled={!canPublish || !result} loading={busy === "publish"} onClick={() => void publish(true)}>Publish to students</Button>
              : <Button variant="secondary" disabled={!canPublish} loading={busy === "publish"} onClick={() => void publish(false)}>Hide from students</Button>}
          </div>
          <p className="text-xs text-muted">Students only ever see the winner and the final scores, and only after you publish. You can still edit published results; students see changes as soon as you save. Publishing needs the debate to be in the scoring stage and students to still have access (before you end the debate).</p>
        </div>
      )}
    </Card>
  );
}
