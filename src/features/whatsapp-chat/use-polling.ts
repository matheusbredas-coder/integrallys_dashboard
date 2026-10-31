"use client";

import { useEffect, useRef } from "react";

/**
 * Runs `fn` now and every `ms` while the tab is visible; catches up as soon as
 * the tab comes back. Every open /conversas tab costs an Evolution call per tick,
 * so a tab left in the background stops asking.
 */
export function usePolling(fn: () => unknown, ms: number, deps: unknown[]) {
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let running = false;
    const tick = async () => {
      if (stopped || running) return;
      running = true;
      if (document.visibilityState === "visible") {
        try { await fnRef.current(); } catch { /* the next tick tries again */ }
      }
      running = false;
      if (!stopped) timer = setTimeout(tick, ms);
    };
    const onVisible = () => {
      // Mid-request, the running tick reschedules itself; don't start a second loop.
      if (document.visibilityState !== "visible" || running) return;
      clearTimeout(timer);
      void tick();
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, ...deps]);
}
