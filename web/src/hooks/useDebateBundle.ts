import { useCallback, useEffect, useRef, useState } from "react";
import { subscribeToDebate, type ChangePayload } from "@backend/realtime";
import { supabase } from "../lib/supabase";
import { idbGet, idbSet } from "../lib/idb";
import { EMPTY_BUNDLE, type Bundle } from "../lib/types";
import { useToast } from "../state/toasts";
import { STATE_LABEL } from "../lib/format";

type Key = keyof Bundle;
const ALL_KEYS: Key[] = ["debate", "rounds", "timers", "teams", "students", "schedules", "questions", "scores", "result", "resultScores", "permissions"];
const TABLE_KEYS: Record<string, Key[]> = {
  debates: ["debate"], rounds: ["rounds"], timers: ["timers"], teams: ["teams"], students: ["students"], schedules: ["schedules"],
  questions: ["questions"], scores: ["scores"], results: ["result", "resultScores"], result_team_scores: ["resultScores"], debate_permissions: ["permissions"],
};

async function fetchKey(key: Key, id: string, role: "teacher" | "student"): Promise<unknown> {
  const rows = async (table: string, order?: string, extra?: (q: any) => any) => {
    let q: any = supabase.from(table).select("*").eq("debate_id", id);
    if (extra) q = extra(q);
    if (order) q = q.order(order);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  };
  switch (key) {
    case "debate": {
      const { data, error } = await supabase.from("debates").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    }
    case "rounds": return rows("rounds", "position");
    case "timers": return rows("timers");
    case "teams": return rows("teams", "name");
    case "students": return rows("students", "display_name", (q) => q.is("removed_at", null));
    case "schedules": return rows("schedules", "starts_at");
    case "questions": return rows("questions", "position");
    case "scores": return role === "teacher" ? rows("scores") : [];
    case "permissions": return role === "teacher" ? rows("debate_permissions") : [];
    case "result": {
      const { data, error } = await supabase.from("results").select("*").eq("debate_id", id).maybeSingle();
      if (error) throw error;
      return data;
    }
    case "resultScores": return rows("result_team_scores");
  }
}

export interface BundleState {
  data: Bundle;
  loading: boolean;
  error: string | null;
  stale: boolean;
  notFound: boolean;
  connected: boolean;
  presenceTick: number;
  reload: () => Promise<void>;
  reloadKeys: (keys: Key[]) => Promise<void>;
}

/** Loads everything for one debate, keeps it fresh through Realtime, and caches it in IndexedDB. */
export function useDebateBundle(debateId: string | undefined, role: "teacher" | "student", accessToken?: string): BundleState {
  const [data, setData] = useState<Bundle>(EMPTY_BUNDLE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [connected, setConnected] = useState(false);
  const [presenceTick, setPresenceTick] = useState(0);
  const loaded = useRef(false);
  const cacheKey = `bundle:${role}:${debateId}`;

  const load = useCallback(async (keys: Key[]) => {
    if (!debateId) return;
    const settled = await Promise.allSettled(keys.map((k) => fetchKey(k, debateId, role)));
    const patch: Partial<Bundle> = {};
    let failed: unknown = null;
    settled.forEach((r, i) => { if (r.status === "fulfilled") (patch as Record<string, unknown>)[keys[i]] = r.value; else failed = r.reason; });
    if (Object.keys(patch).length) setData((prev) => ({ ...prev, ...patch }));
    if (failed) {
      setStale(true);
      if (!loaded.current) setError((failed as { message?: string })?.message ?? "Couldn't load this debate.");
    } else {
      setStale(false);
      setError(null);
      loaded.current = true;
      if (keys.includes("debate") && (patch as { debate?: unknown }).debate === null) setNotFound(true);
      else if (keys.includes("debate")) setNotFound(false);
    }
    setLoading(false);
  }, [debateId, role]);

  // 1) show cached data immediately, 2) refresh from the server
  useEffect(() => {
    if (!debateId) return;
    let alive = true;
    loaded.current = false;
    setLoading(true);
    setData(EMPTY_BUNDLE);
    void idbGet<Bundle>("cache", cacheKey).then((cached) => {
      if (alive && cached && !loaded.current) { setData(cached); setStale(true); setLoading(false); }
    });
    void load(ALL_KEYS);
    return () => { alive = false; };
  }, [debateId, cacheKey, load]);

  // persist the confirmed server data for offline use
  const saveTimer = useRef<number>();
  useEffect(() => {
    if (!data.debate || !loaded.current) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void idbSet("cache", cacheKey, data), 600);
  }, [data, cacheKey]);

  // realtime: tiny change messages -> refetch just the affected tables
  const pending = useRef(new Set<Key>());
  const flushTimer = useRef<number>();
  useEffect(() => {
    if (!debateId) return;
    const onChange = (p: ChangePayload) => {
      if (p.t === "presence") { setPresenceTick((n) => n + 1); return; }
      const keys = TABLE_KEYS[p.t];
      if (!keys) return;
      keys.forEach((k) => pending.current.add(k));
      window.clearTimeout(flushTimer.current);
      flushTimer.current = window.setTimeout(() => {
        const ks = [...pending.current];
        pending.current.clear();
        void load(ks);
      }, 120);
    };
    const stop = subscribeToDebate(supabase as never, debateId, {
      staff: role === "teacher", accessToken, onChange,
      onResync: () => void load(ALL_KEYS),
      onStatus: (s) => setConnected(s === "SUBSCRIBED"),
    });
    return () => { stop(); window.clearTimeout(flushTimer.current); };
  }, [debateId, role, accessToken, load]);

  return { data, loading, error, stale, notFound, connected, presenceTick, reload: () => load(ALL_KEYS), reloadKeys: load };
}

/** Raises in-app notifications when something changes (state, timers, questions, results). In memory only. */
export function useDebateNotifications(data: Bundle): void {
  const { push } = useToast();
  const prev = useRef<Bundle | null>(null);
  useEffect(() => {
    if (!data.debate) return;
    const p = prev.current;
    prev.current = data;
    if (!p?.debate || p.debate.id !== data.debate.id) return;
    if (p.debate.state !== data.debate.state) push("info", `Debate is now: ${STATE_LABEL[data.debate.state]}`);
    for (const t of data.timers) {
      const o = p.timers.find((x) => x.id === t.id);
      if (!o || o.state === t.state) continue;
      const title = data.rounds.find((r) => r.id === t.round_id)?.title ?? "Timer";
      const verb = { running: o.state === "paused" ? "resumed" : "started", paused: "paused", finished: "finished", idle: "reset" }[t.state];
      push("info", `${title}: timer ${verb}`);
    }
    if (p.result?.status !== "published" && data.result?.status === "published") push("success", "Results have been published");
    else if (p.result?.status === "published" && data.result?.status === "published" && p.result.version !== data.result.version) push("info", "Published results were updated");
    for (const q of data.questions) {
      if (q.status === "released" && !p.questions.some((x) => x.id === q.id && x.status === "released")) push("info", "A new question was released");
    }
  }, [data, push]);
}
