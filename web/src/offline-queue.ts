// Offline queue for teacher edits. Ops are applied on the server by public.apply_client_ops,
// which is idempotent (op_id) and merges per field (see 0003_rpc.sql).
// Pass the last CONFIRMED server row (not the optimistic local copy) when enqueuing updates,
// otherwise the recorded base values would already contain your own pending edits.

export type Row = Record<string, unknown> & { id: string; version?: number };
export type OpAction = "insert" | "update" | "delete";

export type QueuedOp = {
  op_id: string;
  table: string;
  action: OpAction;
  row_id: string;
  base_version: number | null;
  base: Record<string, unknown>;
  changes: Record<string, unknown>;
  client_ts: string;
  attempts: number;
  blocked?: boolean; // waiting for a manual conflict resolution
};

export type ServerResult = {
  op_id: string;
  status: "applied" | "conflict" | "error";
  row?: Row;
  server_row?: Row;
  conflicts?: { field: string; server: unknown; base: unknown }[];
  reason?: string;
  code?: string;
  message?: string;
  replayed?: boolean;
};

export interface QueueStorage {
  load(): Promise<QueuedOp[]>;
  save(ops: QueuedOp[]): Promise<void>;
}
export interface Transport {
  apply(ops: Omit<QueuedOp, "attempts" | "blocked">[]): Promise<ServerResult[]>;
}

export type ConflictStrategy = "server_wins" | "client_wins" | "manual";
export type ConflictInfo = { op: QueuedOp; result: ServerResult };
export type FlushSummary = { applied: number; conflicts: number; failed: number; remaining: number; offline: boolean };

export type QueueOptions = {
  storage: QueueStorage;
  transport: Transport;
  strategy?: ConflictStrategy;
  newId?: () => string;
  now?: () => Date;
  maxBatch?: number;
  maxAttempts?: number;
  onApplied?: (op: QueuedOp, row: Row | undefined) => void;
  onConflict?: (c: ConflictInfo) => void;
  onFailed?: (op: QueuedOp, result: ServerResult) => void;
};

const PERMANENT = (code?: string) =>
  !!code && (code.startsWith("23") || code === "42501" || code === "22P02" || (code.startsWith("PT4") && code !== "PT409"));

function pick(row: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = row[k] ?? null;
  return out;
}

export class OfflineQueue {
  private ops: QueuedOp[] = [];
  private loaded = false;
  private flushing = false;
  private o: Required<Pick<QueueOptions, "strategy" | "maxBatch" | "maxAttempts">> & QueueOptions;

  constructor(options: QueueOptions) {
    this.o = { strategy: "manual", maxBatch: 50, maxAttempts: 5, ...options };
  }

  private newId(): string {
    return (this.o.newId ?? (() => crypto.randomUUID()))();
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.loaded) {
      this.ops = await this.o.storage.load();
      this.loaded = true;
    }
  }

  private persist(): Promise<void> {
    return this.o.storage.save(this.ops);
  }

  async pending(): Promise<QueuedOp[]> {
    await this.ensureLoaded();
    return this.ops.map((x) => ({ ...x }));
  }

  insert(table: string, id: string, values: Record<string, unknown>): Promise<void> {
    return this.add({ table, action: "insert", row_id: id, base_version: null, base: {}, changes: values });
  }

  update(table: string, serverRow: Row, changes: Record<string, unknown>): Promise<void> {
    return this.add({ table, action: "update", row_id: serverRow.id, base_version: serverRow.version ?? null, base: pick(serverRow, Object.keys(changes)), changes });
  }

  remove(table: string, serverRow: Row): Promise<void> {
    return this.add({ table, action: "delete", row_id: serverRow.id, base_version: serverRow.version ?? null, base: {}, changes: {} });
  }

  private async add(i: Pick<QueuedOp, "table" | "action" | "row_id" | "base_version" | "base" | "changes">): Promise<void> {
    await this.ensureLoaded();
    const idx = this.ops.findIndex((x) => x.table === i.table && x.row_id === i.row_id && !x.blocked);
    const existing = idx >= 0 ? this.ops[idx] : undefined;
    if (existing) {
      if (existing.action === "insert" && i.action === "update") {
        existing.changes = { ...existing.changes, ...i.changes };
        return this.persist();
      }
      if (existing.action === "insert" && i.action === "delete") {
        this.ops.splice(idx, 1); // created and deleted while offline: nothing to send
        return this.persist();
      }
      if (existing.action === "update" && i.action === "update") {
        existing.changes = { ...existing.changes, ...i.changes };
        for (const k of Object.keys(i.base)) if (!(k in existing.base)) existing.base[k] = i.base[k];
        return this.persist();
      }
      if (existing.action === "update" && i.action === "delete") {
        this.ops[idx] = { ...existing, action: "delete", changes: {}, base: {} };
        return this.persist();
      }
    }
    this.ops.push({ ...i, op_id: this.newId(), client_ts: (this.o.now?.() ?? new Date()).toISOString(), attempts: 0 });
    return this.persist();
  }

  /** Sends queued ops in order. Safe to call repeatedly (e.g. on reconnect); concurrent calls are ignored. */
  async flush(): Promise<FlushSummary> {
    await this.ensureLoaded();
    const summary: FlushSummary = { applied: 0, conflicts: 0, failed: 0, remaining: 0, offline: false };
    if (this.flushing) return { ...summary, remaining: this.ops.length };
    this.flushing = true;
    try {
      for (let guard = 0; guard < 20; guard++) {
        const blockedRows = new Set(this.ops.filter((x) => x.blocked).map((x) => `${x.table}:${x.row_id}`));
        const batch = this.ops.filter((x) => !x.blocked && !blockedRows.has(`${x.table}:${x.row_id}`)).slice(0, this.o.maxBatch);
        if (batch.length === 0) break;
        let results: ServerResult[];
        try {
          results = await this.o.transport.apply(batch.map(({ attempts: _a, blocked: _b, ...wire }) => wire));
        } catch {
          summary.offline = true; // network failure: keep everything and retry later
          break;
        }
        let progressed = false;
        for (const op of batch) {
          const res = results.find((r) => r.op_id === op.op_id);
          if (!res) continue; // server did not answer for this op: leave it queued
          if (res.status === "applied") {
            this.drop(op.op_id);
            progressed = true;
            summary.applied++;
            this.o.onApplied?.(op, res.row);
          } else if (res.status === "conflict") {
            summary.conflicts++;
            progressed = true;
            this.resolve(op, res);
          } else if (PERMANENT(res.code) || op.attempts + 1 >= this.o.maxAttempts) {
            this.drop(op.op_id);
            progressed = true;
            summary.failed++;
            this.o.onFailed?.(op, res);
          } else {
            op.attempts++;
          }
        }
        await this.persist();
        if (!progressed) break;
      }
    } finally {
      this.flushing = false;
    }
    summary.remaining = this.ops.length;
    return summary;
  }

  private drop(opId: string): void {
    this.ops = this.ops.filter((x) => x.op_id !== opId);
  }

  /** Returns true when the op stays queued for another attempt. */
  private resolve(op: QueuedOp, res: ServerResult): boolean {
    const info: ConflictInfo = { op: { ...op }, result: res };
    if (this.o.strategy === "server_wins" || !res.server_row) {
      this.drop(op.op_id);
      this.o.onConflict?.(info);
      return false;
    }
    if (this.o.strategy === "client_wins" && op.attempts + 1 < this.o.maxAttempts) {
      // Rebase onto the server's current values and resend with a fresh op_id.
      op.op_id = this.newId();
      op.attempts++;
      op.base_version = res.server_row.version ?? null;
      op.base = pick(res.server_row, Object.keys(op.changes));
      this.o.onConflict?.(info);
      return true;
    }
    op.blocked = true; // manual: wait for resolveConflict()
    this.o.onConflict?.(info);
    return false;
  }

  async blocked(): Promise<QueuedOp[]> {
    await this.ensureLoaded();
    return this.ops.filter((x) => x.blocked).map((x) => ({ ...x }));
  }

  /** Manual resolution: keep the server version (drop our edit) or re-apply ours on top of serverRow. */
  async resolveConflict(opId: string, choice: "server" | "client", serverRow?: Row): Promise<void> {
    await this.ensureLoaded();
    const op = this.ops.find((x) => x.op_id === opId);
    if (!op) return;
    if (choice === "server" || !serverRow) {
      this.drop(opId);
    } else {
      op.blocked = false;
      op.op_id = this.newId();
      op.attempts = 0;
      op.base_version = serverRow.version ?? null;
      op.base = pick(serverRow, Object.keys(op.changes));
    }
    await this.persist();
  }
}

/** Minimal in-memory storage for tests and for apps that persist elsewhere. */
export class MemoryStorage implements QueueStorage {
  data: QueuedOp[] = [];
  async load(): Promise<QueuedOp[]> {
    return structuredClone(this.data);
  }
  async save(ops: QueuedOp[]): Promise<void> {
    this.data = structuredClone(ops);
  }
}
