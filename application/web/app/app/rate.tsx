"use client";

import { api } from "@/lib/api";
import { parseRate, rate } from "@/lib/format";
import { onSubmit, useAction, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export const useRate = () => usePoll(() => api<{ rate: number | null }>("/rate"), "rate");

/** The market rate is information for people. In the local demo anyone can move it to try both outcomes. */
export function RateBox({ market }: { market: ReturnType<typeof useRate> }) {
  const { config } = useWallet();
  const { busy, run, status } = useAction();
  if (!market.data?.rate) return null;
  return (
    <section className="rate">
      <h2>Market rate: {rate(market.data.rate)} per USDC</h2>
      <p className="muted">Shown for comparison only. The contracts never read it.{!config!.demo && " It is the daily US dollar rate of the European Central Bank."}</p>
      {config!.demo && (
        <form onSubmit={onSubmit((f) => run(async () => {
          await api("/rate", { json: { rate: Number(parseRate(String(f.get("rate")))) } });
          await market.refresh();
          return "Market rate changed.";
        }))}>
          <label>Try another rate<input name="rate" inputMode="numeric" required placeholder="15000" /></label>
          <button className="cta" disabled={busy}>Set rate</button>
        </form>
      )}
      {status}
    </section>
  );
}
