// Realtime subscription helper. The database broadcasts tiny {t, op, id, v} messages on
// private channels debate:<id> (students and teachers) and debate:<id>:staff (teachers).
// Broadcast has no replay, so every (re)connect must trigger a refetch via onResync.

export type ChangePayload = { t: string; op: "INSERT" | "UPDATE" | "DELETE" | "ONLINE"; id: string; v?: number | null };

export interface ChannelLike {
  on(type: "broadcast", filter: { event: string }, cb: (msg: { payload: ChangePayload }) => void): ChannelLike;
  subscribe(cb?: (status: string, err?: unknown) => void): unknown;
}
export interface RealtimeClientLike {
  channel(name: string, opts?: unknown): ChannelLike;
  realtime: { setAuth(token?: string): unknown };
  removeChannel(channel: unknown): unknown;
}

/** Drops stale or duplicate versions so out-of-order delivery cannot roll the UI back. */
export class ChangeTracker {
  private seen = new Map<string, number>();
  shouldApply(p: ChangePayload): boolean {
    if (p.op === "DELETE" || p.op === "ONLINE" || typeof p.v !== "number") return true;
    const key = `${p.t}:${p.id}`;
    const last = this.seen.get(key);
    if (last !== undefined && p.v <= last) return false;
    this.seen.set(key, p.v);
    return true;
  }
  reset(): void {
    this.seen.clear();
  }
}

export type SubscribeOptions = {
  staff: boolean; // true for teachers: also joins the :staff channel
  accessToken?: string;
  onChange: (p: ChangePayload) => void;
  onResync: () => void;
  onStatus?: (status: string) => void;
};

export function subscribeToDebate(client: RealtimeClientLike, debateId: string, o: SubscribeOptions): () => void {
  if (o.accessToken) client.realtime.setAuth(o.accessToken);
  const tracker = new ChangeTracker();
  const names = o.staff ? [`debate:${debateId}`, `debate:${debateId}:staff`] : [`debate:${debateId}`];
  const channels = names.map((name) => {
    let everSubscribed = false;
    const ch = client.channel(name, { config: { private: true } });
    ch.on("broadcast", { event: "change" }, ({ payload }) => {
      if (tracker.shouldApply(payload)) o.onChange(payload);
    }).subscribe((status) => {
      o.onStatus?.(status);
      if (status === "SUBSCRIBED") {
        if (everSubscribed) tracker.reset();
        everSubscribed = true;
        o.onResync(); // initial load and every reconnect
      }
    });
    return ch;
  });
  return () => channels.forEach((c) => client.removeChannel(c));
}
