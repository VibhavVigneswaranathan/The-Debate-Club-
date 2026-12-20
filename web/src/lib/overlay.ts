// Shows queued (not yet confirmed) edits on top of the last confirmed server data so the UI
// responds immediately, including while offline. Confirmed rows are never mutated.
import type { QueuedOp } from "@backend/offline-queue";
import type { Bundle } from "./types";

type Keyed = { id: string };
const TABLE_KEY: Record<string, keyof Bundle> = {
  rounds: "rounds", teams: "teams", schedules: "schedules", questions: "questions", scores: "scores",
};

function patch<T extends Keyed>(rows: T[], table: string, ops: QueuedOp[]): T[] {
  let out = rows;
  for (const op of ops.filter((o) => o.table === table)) {
    if (op.action === "insert") {
      if (!out.some((r) => r.id === op.row_id)) out = [...out, { id: op.row_id, version: 0, ...op.changes } as unknown as T];
    } else if (op.action === "update") {
      out = out.map((r) => (r.id === op.row_id ? ({ ...r, ...op.changes } as T) : r));
    } else {
      out = out.filter((r) => r.id !== op.row_id);
    }
  }
  return out;
}

export function applyPending(data: Bundle, ops: QueuedOp[]): Bundle {
  if (ops.length === 0) return data;
  const next: Bundle = { ...data };
  for (const [table, key] of Object.entries(TABLE_KEY)) {
    (next as unknown as Record<string, unknown>)[key] = patch((data[key] as unknown as Keyed[]) ?? [], table, ops);
  }
  const dOps = ops.filter((o) => o.table === "debates" && o.action === "update");
  if (data.debate && dOps.length) next.debate = dOps.reduce((d, o) => ({ ...d, ...o.changes }), data.debate);
  next.rounds = [...next.rounds].sort((a, b) => a.position - b.position);
  next.questions = [...next.questions].sort((a, b) => a.position - b.position);
  return next;
}
