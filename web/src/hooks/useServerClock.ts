import { useEffect, useRef, useState } from "react";
import { measureClock, type ClockSync } from "@backend/timer-sync";
import { supabase } from "../lib/supabase";

/** Measures the offset between this device and the database clock so every screen shows the same time. */
export function useServerClock(): { serverNow: () => number; ready: boolean } {
  const sync = useRef<ClockSync | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const s = await measureClock(async () => {
          const { data, error } = await supabase.rpc("server_now");
          if (error || !data) throw new Error("clock");
          return data as string;
        }, 4);
        if (alive) { sync.current = s; setReady(true); }
      } catch { /* keep the previous estimate; retried on the next interval */ }
    };
    void run();
    const iv = window.setInterval(run, 5 * 60 * 1000);
    window.addEventListener("online", run);
    return () => { alive = false; window.clearInterval(iv); window.removeEventListener("online", run); };
  }, []);
  return { serverNow: () => (sync.current ? sync.current.serverNow() : Date.now()), ready };
}
