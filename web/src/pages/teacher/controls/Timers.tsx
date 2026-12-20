import { useEffect, useRef } from "react";
import { isExpired } from "@backend/timer-sync";
import { supabase } from "../../../lib/supabase";
import { useAction } from "../../../hooks/useAction";
import { Banner, Button, Card, Empty } from "../../../components/ui";
import { Countdown } from "../../../components/Shared";
import { KIND_LABEL } from "../../../lib/format";
import type { Timer } from "../../../lib/types";
import { useDebate } from "../context";

export default function Timers() {
  const d = useDebate();
  const { busy, run } = useAction();
  const finishing = useRef(new Set<string>());
  const active = d.debate.state === "research" || d.debate.state === "live";
  const canTimers = d.can("can_control_timers") && active && !d.debate.deleted_at && d.online;
  const rounds = d.data.rounds;

  const cmd = (t: Timer, command: string) => run(`${t.id}-${command}`, async () => {
    const { error } = await supabase.rpc("timer_command", { p_timer_id: t.id, p_command: command, p_expected_version: t.version });
    if (error) throw error;
    await d.state.reloadKeys(["timers"]);
  });

  // When a running timer reaches zero, one teacher's screen tells the server it has finished.
  useEffect(() => {
    if (!canTimers) return;
    const iv = window.setInterval(() => {
      for (const t of d.data.timers) {
        if (t.state === "running" && isExpired(t, d.serverNow()) && !finishing.current.has(`${t.id}-${t.version}`)) {
          finishing.current.add(`${t.id}-${t.version}`);
          void supabase.rpc("timer_command", { p_timer_id: t.id, p_command: "finish" }).then(() => d.state.reloadKeys(["timers"]));
        }
      }
    }, 500);
    return () => window.clearInterval(iv);
  }, [canTimers, d]);

  return (
    <div className="space-y-4">
      {!active && <Banner kind="warn">Timers run while the debate is in the research or live stage. Change the stage in Overview.</Banner>}
      {!d.can("can_control_timers") && <Banner>You can watch timers but need the "control timers" permission to operate them.</Banner>}
      {rounds.length === 0 ? <Empty>Add rounds first; each round gets its own timer.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {rounds.map((r) => {
            const t = d.data.timers.find((x) => x.round_id === r.id);
            if (!t) return null;
            return (
              <Card key={r.id} title={<span>{r.title} <span className="text-sm font-normal text-muted">· {KIND_LABEL[r.kind]}</span></span>}>
                <div className="flex items-center justify-between gap-3">
                  <Countdown timer={t} serverNow={d.serverNow} big />
                  <div className="flex flex-wrap justify-end gap-2">
                    {t.state === "idle" && <Button disabled={!canTimers} loading={busy === `${t.id}-start`} onClick={() => void cmd(t, "start")}>Start</Button>}
                    {t.state === "running" && <Button variant="secondary" disabled={!canTimers} loading={busy === `${t.id}-pause`} onClick={() => void cmd(t, "pause")}>Pause</Button>}
                    {t.state === "paused" && <Button disabled={!canTimers} loading={busy === `${t.id}-resume`} onClick={() => void cmd(t, "resume")}>Resume</Button>}
                    {(t.state === "running" || t.state === "paused") && <Button variant="secondary" disabled={!canTimers} loading={busy === `${t.id}-finish`} onClick={() => void cmd(t, "finish")}>Finish</Button>}
                    {t.state !== "idle" && <Button variant="ghost" disabled={!canTimers} loading={busy === `${t.id}-reset`} onClick={() => void cmd(t, "reset")}>Reset</Button>}
                  </div>
                </div>
                <p className="mt-2 text-xs capitalize text-muted">{t.state}</p>
              </Card>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted">Only one timer can run at a time. Every device shows the same time because it is calculated from the server's clock.</p>
    </div>
  );
}
