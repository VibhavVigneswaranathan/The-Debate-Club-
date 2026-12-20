import { useEffect, useState } from "react";
import { isExpired, remainingMs } from "@backend/timer-sync";
import type { Timer } from "../lib/types";
import { fmtClock, STATE_LABEL } from "../lib/format";
import { Badge, Button, Modal } from "./ui";
import { useToast } from "../state/toasts";
import { useAuth } from "../state/auth";
import { queueService } from "../lib/queue";
import { supabase } from "../lib/supabase";
import type { Row, QueuedOp } from "@backend/offline-queue";

/** Counts down from the SERVER clock, so every device shows the same time. */
export function Countdown({ timer, serverNow, big }: { timer: Timer; serverNow: () => number; big?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (timer.state !== "running") return;
    const iv = window.setInterval(() => tick((n) => n + 1), 200);
    return () => window.clearInterval(iv);
  }, [timer.state, timer.id]);
  const now = serverNow();
  const left = remainingMs(timer, now);
  const expired = isExpired(timer, now);
  return (
    <span aria-live="off" className={`font-mono tabular-nums ${big ? "text-5xl sm:text-6xl" : "text-2xl"} ${expired ? "text-red-700" : timer.state === "running" ? "text-accent" : "text-ink"}`}>
      {fmtClock(left)}
    </span>
  );
}

export function StateBadge({ state }: { state: string }) {
  return <Badge tone={state === "live" ? "accent" : state === "ended" ? "neutral" : "warn"}>{STATE_LABEL[state] ?? state}</Badge>;
}

export function ConnectionBar({ online, connected, stale, pending }: { online: boolean; connected: boolean; stale: boolean; pending: number }) {
  if (online && connected && !stale && pending === 0) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
      {!online && <span>You're offline. Showing saved data; edits will sync when you reconnect.</span>}
      {online && !connected && <span>Reconnecting to live updates…</span>}
      {stale && online && <span>Some data may be out of date.</span>}
      {pending > 0 && <span>{pending} change{pending === 1 ? "" : "s"} waiting to sync</span>}
    </div>
  );
}

export function NotificationBell() {
  const { recent } = useToast();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label={`Notifications (${recent.length})`} className="relative rounded-md p-2 hover:bg-black/5">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>
        {recent.length > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent" />}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-72 rounded-lg border border-line bg-white p-2 shadow-lg">
          {recent.length === 0 ? <p className="p-2 text-sm text-muted">Nothing new.</p> : (
            <ul className="max-h-72 space-y-1 overflow-auto text-sm">
              {recent.map((n) => <li key={n.id} className="rounded px-2 py-1.5 hover:bg-paper">{n.text}<span className="ml-2 text-xs text-muted">{new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></li>)}
            </ul>
          )}
          <p className="px-2 pt-1 text-[11px] text-muted">Kept in memory for this visit only.</p>
        </div>
      )}
    </div>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-3 sm:items-end">
      {toasts.map((t) => (
        <div key={t.id} role={t.kind === "error" ? "alert" : "status"}
          className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-lg px-4 py-3 text-sm shadow-lg ${t.kind === "error" ? "bg-red-800 text-white" : t.kind === "success" ? "bg-green-800 text-white" : "bg-ink text-white"}`}>
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="opacity-70 hover:opacity-100">×</button>
        </div>
      ))}
    </div>
  );
}

export function ImpersonationBanner() {
  const { impersonating, profile, stopImpersonation } = useAuth();
  if (!impersonating) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#80634D] px-4 py-2 text-sm text-white">
      <span>System Manager view: you are using {profile?.full_name ?? "a teacher"}'s interface.</span>
      <button onClick={() => void stopImpersonation()} className="rounded bg-white/20 px-3 py-1 font-medium hover:bg-white/30">Return to System Manager</button>
    </div>
  );
}

/** Edits that could not be merged automatically: the teacher chooses whose version wins. */
export function ConflictCenter() {
  const [blocked, setBlocked] = useState<QueuedOp[]>([]);
  const [server, setServer] = useState<Record<string, Row | null>>({});
  useEffect(() => {
    const sync = () => setBlocked([...queueService.blocked]);
    sync();
    return queueService.subscribe(sync);
  }, []);
  useEffect(() => {
    blocked.forEach((op) => {
      if (op.op_id in server) return;
      void supabase.from(op.table).select("*").eq("id", op.row_id).maybeSingle().then(({ data }) => setServer((s) => ({ ...s, [op.op_id]: (data as Row | null) ?? null })));
    });
  }, [blocked, server]);
  if (blocked.length === 0) return null;
  const op = blocked[0];
  const row = server[op.op_id];
  return (
    <Modal title="Conflicting changes" onClose={() => undefined} wide>
      <p className="mb-3 text-sm text-muted">Someone else changed the same item while you were editing. Choose which version to keep ({blocked.length} to review).</p>
      <p className="mb-2 text-sm font-medium capitalize">{op.table.replace("_", " ")}{op.action === "delete" ? " (delete)" : ""}</p>
      <table className="mb-4 w-full text-sm">
        <thead><tr className="text-left text-muted"><th className="py-1">Field</th><th>Yours</th><th>Current</th></tr></thead>
        <tbody>
          {(op.action === "delete" ? ["(delete this item)"] : Object.keys(op.changes)).map((f) => (
            <tr key={f} className="border-t border-line align-top">
              <td className="py-1 pr-2 font-mono text-xs">{f}</td>
              <td className="pr-2">{op.action === "delete" ? "Delete" : String(op.changes[f] ?? "")}</td>
              <td>{row === undefined ? "…" : row === null ? "(deleted)" : op.action === "delete" ? "Changed" : String(row[f] ?? "")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => void queueService.resolveConflict(op.op_id, "server")}>Keep current</Button>
        <Button disabled={!row} onClick={() => row && void queueService.resolveConflict(op.op_id, "client", row)}>Keep mine</Button>
      </div>
    </Modal>
  );
}
