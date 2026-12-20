// Wires the (unit-tested) OfflineQueue to IndexedDB storage and the apply_client_ops RPC.
import { OfflineQueue, type ConflictInfo, type QueuedOp, type QueueStorage, type Row, type ServerResult, type Transport } from "@backend/offline-queue";
import { idbGet, idbSet } from "./idb";
import { supabase } from "./supabase";

class IdbStorage implements QueueStorage {
  key: string;
  constructor(key: string) { this.key = key; }
  async load(): Promise<QueuedOp[]> { return (await idbGet<QueuedOp[]>("queue", this.key)) ?? []; }
  async save(ops: QueuedOp[]): Promise<void> { await idbSet("queue", this.key, ops); }
}

const transport: Transport = {
  async apply(ops) {
    const { data, error } = await supabase.rpc("apply_client_ops", { p_ops: ops });
    if (error) throw new Error(error.message); // treated as "try again later" by the queue
    return (data ?? []) as ServerResult[];
  },
};

export type QueueEvent =
  | { type: "changed" }
  | { type: "flushed"; applied: number }
  | { type: "conflict"; info: ConflictInfo }
  | { type: "failed"; op: QueuedOp; result: ServerResult };
type Listener = (e: QueueEvent) => void;

class QueueService {
  private queue: OfflineQueue | null = null;
  private userId: string | null = null;
  private listeners = new Set<Listener>();
  private timer: number | null = null;
  pending: QueuedOp[] = [];
  blocked: QueuedOp[] = [];

  subscribe(l: Listener): () => void { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
  private emit(e: QueueEvent) { this.listeners.forEach((l) => l(e)); }

  async init(userId: string): Promise<void> {
    if (this.userId === userId && this.queue) return;
    this.userId = userId;
    this.queue = new OfflineQueue({
      storage: new IdbStorage(`ops:${userId}`), transport, strategy: "manual",
      onConflict: (info) => this.emit({ type: "conflict", info }),
      onFailed: (op, result) => this.emit({ type: "failed", op, result }),
    });
    await this.refresh();
    window.addEventListener("online", () => void this.flush());
    this.timer ??= window.setInterval(() => { if (this.pending.length > 0) void this.flush(); }, 30000);
    void this.flush();
  }

  private async refresh() {
    if (!this.queue) return;
    const all = await this.queue.pending();
    this.pending = all.filter((o) => !o.blocked);
    this.blocked = all.filter((o) => o.blocked);
    this.emit({ type: "changed" });
  }

  private get q(): OfflineQueue {
    if (!this.queue) throw new Error("queue not initialised");
    return this.queue;
  }

  async update(table: string, serverRow: Row, changes: Record<string, unknown>) { await this.q.update(table, serverRow, changes); await this.afterEnqueue(); }
  async insert(table: string, id: string, values: Record<string, unknown>) { await this.q.insert(table, id, values); await this.afterEnqueue(); }
  async remove(table: string, serverRow: Row) { await this.q.remove(table, serverRow); await this.afterEnqueue(); }

  private async afterEnqueue() {
    await this.refresh();
    if (navigator.onLine) void this.flush();
  }

  async flush(): Promise<void> {
    if (!this.queue) return;
    const s = await this.queue.flush();
    await this.refresh();
    if (s.applied > 0 || s.conflicts > 0 || s.failed > 0) this.emit({ type: "flushed", applied: s.applied });
  }

  async resolveConflict(opId: string, choice: "server" | "client", serverRow?: Row) {
    await this.q.resolveConflict(opId, choice, serverRow);
    await this.refresh();
    void this.flush();
  }
}

export const queueService = new QueueService();
