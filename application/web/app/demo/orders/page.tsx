"use client";

import Link from "next/link";
import { api, type Agreement, type OrderSummary } from "@/lib/api";
import { publish } from "@/lib/create";
import { OPTION_TEXT, STATUS_TEXT, usdc } from "@/lib/format";
import { RequireLogin, useAction, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export default function OrdersPage() {
  return <RequireLogin><Orders /></RequireLogin>;
}

function Orders() {
  const wallet = useWallet();
  const { data, error, refresh } = usePoll(
    () => api<{ orders: OrderSummary[]; drafts: Agreement[] }>("/orders"),
    wallet.me!.wallet,
  );
  const { busy, run, status } = useAction();
  return (
    <>
      <h1>Your <strong>orders</strong></h1>
      {error && <p className="bad">{error}</p>}
      {status}
      {!data && !error && <p>Loading…</p>}
      {data?.orders.length === 0 && <p>No orders yet. {wallet.me!.isFreelancer ? "Create one from New order." : "A freelancer creates the order and sends it to your wallet address."}</p>}
      <div className="list">
        {data?.orders.map((o) => (
          <article className="item" key={o.id}>
            <div>
              <h2><Link href={`/demo/orders/${o.id}`}>#{o.id} {o.category}: {o.deliverable}</Link></h2>
              <p>{STATUS_TEXT[o.status]}{o.option && ` · Option: ${OPTION_TEXT[o.option.status]!.toLowerCase()}`}</p>
              <p className="muted">{o.freelancer === wallet.me!.wallet ? `Client: ${o.clientName}` : `Freelancer: ${o.freelancerName}`}</p>
            </div>
            <p className="figure">{usdc(o.price).replace(" USDC", "")}<small>USDC</small></p>
          </article>
        ))}
      </div>
      {!!data?.drafts.length && (
        <section>
          <h2>Not on the blockchain yet</h2>
          <p className="muted">An order you just sent can take a few seconds to appear above.</p>
          <div className="list">
            {data.drafts.map((a) => (
              <article className="item" key={a.id}>
                <p>{a.category}: {a.deliverable} · {usdc(a.price)}</p>
                <button className="cta" disabled={busy} onClick={() => run(async () => { await publish(wallet, a); await refresh(); return "Order sent."; })}>
                  Send to the client
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
