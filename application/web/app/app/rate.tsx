"use client";

import { api } from "@/lib/api";
import { rate } from "@/lib/format";
import { usePoll } from "@/lib/ui";

export const useRate = () => usePoll(() => api<{ rate: number | null }>("/rate"), "rate", 60_000);

/** The market rate is information for people. */
export function RateBox({ market }: { market: ReturnType<typeof useRate> }) {
  if (!market.data?.rate) return null;
  return (
    <section className="rate">
      <h2>Market rate: {rate(market.data.rate)} per USDC</h2>
      <p className="muted">The daily US dollar rate of the European Central Bank, for comparison only. The contracts never read it.</p>
    </section>
  );
}
