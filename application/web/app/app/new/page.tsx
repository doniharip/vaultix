"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, type Agreement } from "@/lib/api";
import { publish } from "@/lib/create";
import { parseUsdc, rate } from "@/lib/format";
import { onSubmit, RequireLogin, useAction } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export default function CreatePage() {
  return <RequireLogin><Create /></RequireLogin>;
}

function Create() {
  const wallet = useWallet();
  const router = useRouter();
  const { busy, run, status } = useAction();
  const [price, setPrice] = useState("1000");
  const net = Number(price) * (1 - wallet.config!.feeBps / 10_000);
  const market = wallet.config!.rate;

  const submit = (form: FormData) =>
    run(async () => {
      const agreement = await api<Agreement>("/agreements", {
        json: {
          client: String(form.get("client")).trim(),
          category: form.get("category"),
          deliverable: form.get("deliverable"),
          notes: form.get("notes"),
          price: parseUsdc(price).toString(),
          duration: Math.round(Number(form.get("days")) * 86_400),
        },
      });
      try {
        await publish(wallet, agreement);
      } finally {
        // If the transaction fails, the agreement stays available as a draft on the Orders page.
        router.push("/app/orders");
      }
    });

  return (
    <>
      <h1>Create an <strong>order</strong></h1>
      <p className="lead">Enter what you agreed with the client. You deposit nothing. Work starts once the client has paid into escrow.</p>
      <form className="wide" onSubmit={onSubmit(submit)}>
        <label className="full">Client wallet<input name="client" required pattern="\s*0x[0-9a-fA-F]{40}\s*" placeholder="0x…" autoComplete="off" /><span className="muted">The client sends you this in your private chat. They need a Vaultix profile first.</span></label>
        <label>Type of work<select name="category" required>{wallet.config!.categories.map((g) => <option key={g}>{g}</option>)}</select></label>
        <label>What you will deliver<input name="deliverable" required minLength={3} maxLength={200} placeholder="Example: Logo in SVG and PNG" /></label>
        <label>
          Price (USDC)
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required />
          <span className="muted">{net > 0 && `You receive ${net.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC after the fee${market ? `, about ${rate(Math.round(net * market))} at today's rate` : ""}.`}</span>
        </label>
        <label>
          Time to finish (days)
          <input name="days" type="number" min={1} max={90} defaultValue={14} required />
          <span className="muted">Counted from the client&apos;s deposit.</span>
        </label>
        <label className="full">Notes<textarea name="notes" maxLength={1000} placeholder="Number of revisions, file formats, what is not included" /></label>
        <div className="full">
          <button className="cta solid" disabled={busy}>Create order</button>
          {status}
        </div>
      </form>
    </>
  );
}
