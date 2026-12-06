"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot } from "@/lib/types";

/** Live league state: polls /api/state every 4 s (paused while the tab is hidden), applies a
 *  snapshot only if its block is newer than the one on screen, and keeps the last good one on error. */
export function useLeague(initial: Snapshot) {
  const [snap, setSnap] = useState<Snapshot>(initial);
  const [error, setError] = useState<string | null>(null);
  const clock = useRef({ local: 0, served: initial.servedAt });

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) throw new Error(`chain read failed (HTTP ${r.status})`);
      const s = (await r.json()) as Snapshot & { stale?: string };
      setSnap((prev) => (s.block >= prev.block ? s : prev));
      clock.current = { local: Date.now() / 1000, served: s.servedAt };
      setError(s.stale ? `chain read failed, showing block ${s.block}` : null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    clock.current = { local: Date.now() / 1000, served: initial.servedAt };
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (document.visibilityState === "visible") await refresh();
      timer = setTimeout(loop, 4000);
    };
    timer = setTimeout(loop, 4000);
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, initial.servedAt]);

  return { snap, error, refresh, clock };
}

/** Server-clock "now" in unix seconds, ticking every second (immune to a skewed visitor clock). */
export function useNow(clock: React.RefObject<{ local: number; served: number }>, initial: number) {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    const tick = () => {
      const c = clock.current;
      setNow(c.local ? Math.floor(c.served + (Date.now() / 1000 - c.local)) : initial);
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [clock, initial]);
  return now;
}
