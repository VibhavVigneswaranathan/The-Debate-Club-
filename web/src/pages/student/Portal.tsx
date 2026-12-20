import { Badge, Banner, Card, Empty } from "../../components/ui";
import { Countdown } from "../../components/Shared";
import { fmtDateTime, fmtDuration, KIND_LABEL } from "../../lib/format";
import { useStudent } from "./context";

export default function Portal() {
  const { data, debate, team, teammates, serverNow } = useStudent();
  const timer = data.timers.find((t) => t.state === "running") ?? data.timers.find((t) => t.state === "paused");
  const timerRound = data.rounds.find((r) => r.id === timer?.round_id);
  const released = data.questions.filter((q) => q.status === "released");
  const result = data.result?.status === "published" ? data.result : null;

  return (
    <>
      {debate.motion && <Card title="Motion"><p className="text-lg">{debate.motion}</p>{debate.description && <p className="mt-2 whitespace-pre-line text-sm text-muted">{debate.description}</p>}</Card>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Your team">
          {team ? (
            <>
              <p className="text-lg font-semibold">{team.name} {team.side && <Badge>{team.side === "proposition" ? "Proposition" : "Opposition"}</Badge>}</p>
              <ul className="mt-2 space-y-1">
                {(teammates.length ? teammates : data.students.filter((s) => s.team_id === team.id).map((s) => ({ student_id: s.id, display_name: s.display_name, online: false }))).map((m) => (
                  <li key={m.student_id} className="flex items-center gap-2 text-sm">
                    <span className={`h-2.5 w-2.5 rounded-full ${m.online ? "bg-green-600" : "bg-black/20"}`} role="img" aria-label={m.online ? "Online" : "Offline"} />{m.display_name}
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="text-sm text-muted">Your teacher hasn't placed you in a team yet. This page updates by itself when they do.</p>}
        </Card>

        <Card title="Timer">
          {timer ? (
            <div className="space-y-1">
              <p className="text-sm text-muted">{timerRound?.title}{timerRound && ` · ${KIND_LABEL[timerRound.kind]}`}</p>
              <Countdown timer={timer} serverNow={serverNow} big />
              <p className="text-xs capitalize text-muted">{timer.state}</p>
            </div>
          ) : <p className="text-sm text-muted">No timer is running right now.</p>}
        </Card>
      </div>

      <Card title="Questions">
        {released.length === 0 ? <Empty>Your teacher hasn't released any questions yet.</Empty> : <ol className="list-decimal space-y-2 pl-5">{released.map((q) => <li key={q.id}>{q.text}</li>)}</ol>}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Rounds">
          {data.rounds.length === 0 ? <Empty>No rounds yet.</Empty> : (
            <ol className="space-y-2">
              {data.rounds.map((r) => (
                <li key={r.id} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm ${timerRound?.id === r.id ? "bg-accent/10" : ""}`}>
                  <span>{r.title} <span className="text-xs text-muted">· {KIND_LABEL[r.kind]}{r.team_id ? ` · ${data.teams.find((t) => t.id === r.team_id)?.name ?? ""}` : ""}</span></span>
                  <span className="text-muted">{fmtDuration(r.duration_seconds)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card title="Schedule">
          {data.schedules.length === 0 ? <Empty>Nothing scheduled yet.</Empty> : (
            <ul className="space-y-2 text-sm">{data.schedules.map((s) => <li key={s.id}><p className="font-medium">{s.title}</p><p className="text-xs text-muted">{fmtDateTime(s.starts_at)} – {fmtDateTime(s.ends_at)}</p></li>)}</ul>
          )}
        </Card>
      </div>

      <Card title="Results">
        {!result ? <p className="text-sm text-muted">Results appear here once your teacher publishes them.</p> : (
          <div className="space-y-3">
            <Banner kind="success">Winner: <strong>{data.teams.find((t) => t.id === result.winner_team_id)?.name ?? "Not announced"}</strong></Banner>
            <table className="w-full text-sm"><thead><tr className="text-left text-muted"><th className="py-1">Team</th><th className="text-right">Final score</th></tr></thead>
              <tbody>{data.teams.map((t) => <tr key={t.id} className="border-t border-line"><td className="py-1.5">{t.name}</td><td className="text-right font-mono">{data.resultScores.find((r) => r.team_id === t.id)?.final_score ?? "–"}</td></tr>)}</tbody></table>
          </div>
        )}
      </Card>
    </>
  );
}
