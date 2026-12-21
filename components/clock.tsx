"use client";
import { useEffect, useState } from "react";

/**
 * A countdown on the blockchain's clock: `now` is the ledger's time as read at local moment `at`, so a
 * visitor's own clock being wrong doesn't matter.
 */
export function Clock({ until, now, at }: { until: number; now: number; at: number }) {
  const [tick, setTick] = useState(at);
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return <>{span(until - now - Math.max(0, tick - at) / 1000)}</>;
}

export function span(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s >= 2 * 86_400) return `${Math.floor(s / 86_400)} days`;
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
