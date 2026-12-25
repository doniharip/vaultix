"use client";

import Link from "next/link";
import { api, type OrderSummary } from "@/lib/api";
import { time, usdc } from "@/lib/format";
import { RequireLogin, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export default function ArbiterPage() {
  return <RequireLogin><Disputes /></RequireLogin>;
}

function Disputes() {
  const { me, config } = useWallet();
  const { data, error } = usePoll(() => api<OrderSummary[]>("/arbiter/disputes"), me!.wallet);
  return (
    <>
      <h1>Open <strong>disputes</strong></h1>
      {error && <p className="bad">{error}</p>}
      {data?.length === 0 && <p>There are no open disputes.</p>}
      <div className="list">
        {data?.map((o) => (
          <article className="item" key={o.id}>
            <div>
              <h2><Link href={`/demo/orders/${o.id}`}>#{o.id} {o.category}: {o.deliverable}</Link></h2>
              <p>{o.freelancerName} and {o.clientName} · {usdc(o.price)}</p>
              <p className="muted">
                Can be decided from {time(o.disputedAt + config!.negotiationWindow)} to {time(o.disputedAt + config!.negotiationWindow + 7 * 86_400)}
              </p>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
