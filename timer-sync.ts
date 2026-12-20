// Server-authoritative timers. The database stores state, elapsed_ms and started_at (server
// time). Clients never tick a stored value: they compute remaining time from the server clock.

export type TimerRow = {
  state: "idle" | "running" | "paused" | "finished";
  duration_ms: number;
  elapsed_ms: number;
  started_at: string | null;
};

export function remainingMs(t: TimerRow, serverNowMs: number): number {
  if (t.state === "finished") return 0;
  let elapsed = t.elapsed_ms;
  if (t.state === "running" && t.started_at) elapsed += Math.max(0, serverNowMs - Date.parse(t.started_at));
  return Math.max(0, t.duration_ms - elapsed);
}

/** A running timer whose remaining time is 0 is expired even if no one has sent 'finish' yet. */
export function isExpired(t: TimerRow, serverNowMs: number): boolean {
  return t.state === "finished" || (t.state === "running" && remainingMs(t, serverNowMs) === 0);
}

/** Estimates (server clock - client clock) from round trips to public.server_now(); lowest RTT wins. */
export class ClockSync {
  private best: { rtt: number; offset: number } | null = null;

  addSample(clientSendMs: number, serverNowMs: number, clientRecvMs: number): void {
    const rtt = clientRecvMs - clientSendMs;
    if (rtt < 0) return;
    const offset = serverNowMs - (clientSendMs + rtt / 2);
    if (!this.best || rtt < this.best.rtt) this.best = { rtt, offset };
  }

  get offsetMs(): number {
    return this.best?.offset ?? 0;
  }

  get ready(): boolean {
    return this.best !== null;
  }

  serverNow(clientNowMs: number = Date.now()): number {
    return clientNowMs + this.offsetMs;
  }
}

export async function measureClock(
  fetchServerNow: () => Promise<string>,
  samples = 5,
  clock: () => number = () => Date.now(),
): Promise<ClockSync> {
  const sync = new ClockSync();
  for (let i = 0; i < samples; i++) {
    const sent = clock();
    const server = Date.parse(await fetchServerNow());
    sync.addSample(sent, server, clock());
  }
  return sync;
}
