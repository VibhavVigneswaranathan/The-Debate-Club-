import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useParams } from "react-router-dom";
import type { Row } from "@backend/offline-queue";
import { useAuth } from "../../state/auth";
import { useToast } from "../../state/toasts";
import { useDebateBundle, useDebateNotifications } from "../../hooks/useDebateBundle";
import { useServerClock } from "../../hooks/useServerClock";
import { useOnline } from "../../hooks/useOnline";
import { queueService } from "../../lib/queue";
import { applyPending } from "../../lib/overlay";
import { accentFor, applyAccent, NEUTRAL_ACCENT } from "../../lib/theme";
import { humanError } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import type { PermKey } from "../../lib/types";
import { Banner, Button, FullPageSpinner } from "../../components/ui";
import { ConflictCenter, ConnectionBar, StateBadge } from "../../components/Shared";
import { DebateContext, type DebateCtx } from "./context";

export default function DebateScope() {
  const { debateId } = useParams();
  const { session, profile } = useAuth();
  const { push } = useToast();
  const online = useOnline();
  const clock = useServerClock();
  const state = useDebateBundle(debateId, "teacher", session?.access_token);
  const { data } = state;
  useDebateNotifications(data);

  const [, bump] = useState(0);
  useEffect(() => queueService.subscribe((e) => {
    if (e.type === "changed") bump((n) => n + 1);
    if (e.type === "flushed") void state.reload();
    if (e.type === "failed") push("error", humanError({ message: e.result.message, code: e.result.code }));
    if (e.type === "conflict") push("info", "One of your edits clashed with someone else's and needs review.");
  }), [state.reload, push]);

  useEffect(() => {
    applyAccent(accentFor(data.debate?.subject));
    return () => applyAccent(NEUTRAL_ACCENT);
  }, [data.debate?.subject]);

  const pendingOps = queueService.pending;
  const view = useMemo(() => applyPending(data, pendingOps), [data, pendingOps]);

  const find = (table: string, id: string): Row => {
    const key = ({ rounds: "rounds", teams: "teams", schedules: "schedules", questions: "questions", scores: "scores" } as Record<string, keyof typeof data>)[table];
    const rows = (key ? (data[key] as unknown as Row[]) : []) ?? [];
    return rows.find((r) => r.id === id) ?? ({ id, version: 0 } as Row);
  };
  const update = useCallback(async (table: string, id: string, changes: Record<string, unknown>) => {
    await queueService.update(table, table === "debates" && data.debate ? (data.debate as unknown as Row) : find(table, id), changes);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const insert = useCallback(async (table: string, values: Record<string, unknown>) => {
    const id = crypto.randomUUID();
    await queueService.insert(table, id, { debate_id: debateId, ...values });
    return id;
  }, [debateId]);
  const remove = useCallback(async (table: string, id: string) => { await queueService.remove(table, find(table, id)); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state.loading) return <FullPageSpinner label="Loading debate" />;
  if (state.error && !data.debate) return <div className="p-4"><Banner kind="error">{state.error}</Banner><Button className="mt-3" onClick={() => void state.reload()}>Retry</Button></div>;
  if (state.notFound || !data.debate) return <div className="p-4"><Banner kind="warn">This debate doesn't exist or you no longer have access to it.</Banner></div>;

  const debate = view.debate ?? data.debate;
  const userId = profile?.id ?? "";
  const isPrimary = data.debate.primary_teacher_id === userId;
  const myPerm = data.permissions.find((p) => p.teacher_id === userId);
  const ctx: DebateCtx = {
    debateId: data.debate.id, userId, state, data, view, debate, serverNow: clock.serverNow, isPrimary, online,
    can: (p: PermKey) => isPrimary || (myPerm ? myPerm[p] === true : false),
    closed: data.debate.state === "ended" || !!data.debate.deleted_at,
    update, insert, remove,
  };

  return (
    <DebateContext.Provider value={ctx}>
      <ConnectionBar online={online} connected={state.connected} stale={state.stale} pending={queueService.pending.length} />
      <div className="mb-4 flex flex-wrap items-center gap-3 border-b border-line pb-3">
        <span className="h-3 w-3 rounded-full bg-accent" aria-hidden="true" />
        <h1 className="text-xl font-semibold">{debate.title}</h1>
        <StateBadge state={data.debate.state} />
        {!isPrimary && <span className="text-xs text-muted">Co-teacher</span>}
      </div>
      {data.debate.deleted_at && (
        <div className="mb-4"><Banner kind="warn">
          This debate is deleted and hidden from other teachers; student links are withdrawn.{" "}
          {isPrimary && <button className="underline" onClick={async () => {
            const { error } = await supabase.rpc("restore_debate", { p_debate: data.debate!.id });
            if (error) push("error", humanError(error)); else { push("success", "Debate restored. Issue new student links."); void state.reload(); }
          }}>Restore it</button>}
        </Banner></div>
      )}
      {data.debate.state === "ended" && !data.debate.deleted_at && (
        <div className="mb-4"><Banner>This debate has ended. Structure is locked; scores and published results can still be edited.</Banner></div>
      )}
      <Outlet />
      <ConflictCenter />
    </DebateContext.Provider>
  );
}
