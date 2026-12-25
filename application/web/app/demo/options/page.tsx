"use client";

import Link from "next/link";
import { api, type Offer } from "@/lib/api";
import { OPTION_TEXT, rate, rupiah, time, toRupiah, usdc } from "@/lib/format";
import { RequireLogin, useAction, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";
import { RateBox, useRate } from "../rate";

const CLOSED = ["Completed", "Refunded", "Settled", "Resolved"];

export default function OptionsPage() {
  return <RequireLogin><Options /></RequireLogin>;
}

function Options() {
  const { me, approve, sendOption } = useWallet();
  const market = useRate();
  const open = usePoll(() => api<Offer[]>("/options"), me!.wallet);
  const mine = usePoll(() => api<Offer[]>("/options/mine"), me!.wallet);
  const { busy, run, status } = useAction();
  const now = Date.now() / 1_000;

  const act = (task: () => Promise<unknown>, done: string) =>
    run(async () => {
      await task();
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      await Promise.all([open.refresh(), mine.refresh()]);
      return done;
    });

  async function accept(o: Offer) {
    // Same rounding as the contract: the seller locks the rupiah rounded up.
    const locked = (BigInt(o.notional) * BigInt(o.strike) + 9_999n) / 10_000n;
    await approve("rupiah", "options", locked);
    await sendOption("acceptOption", BigInt(o.id), BigInt(o.strike), BigInt(o.premium), BigInt(o.expiry));
  }

  /** What the seller can take back right now, if anything. */
  function releasable(o: Offer) {
    if (o.status !== "Active") return null;
    const closed = CLOSED.includes(o.orderStatus);
    if (now > o.expiry || (closed && o.paidToFreelancer === "0")) return "release";
    return closed && BigInt(o.paidToFreelancer) < BigInt(o.notional) ? "releaseExcess" : null;
  }

  return (
    <>
      <h1>Rate <strong>options</strong></h1>
      <p className="lead">A freelancer pays a premium to lock today&apos;s rate. The seller locks the rupiah until the option ends, and keeps the premium either way.</p>
      {status}
      <RateBox market={market} />

      <section>
        <h2>Open requests</h2>
        <p className="warn">Your rupiah stays locked until the option ends. If the rate falls, your loss can be larger than the premium.</p>
        {open.error && <p className="bad">{open.error}</p>}
        {open.data?.length === 0 && <p>No open requests. Freelancers ask for an option from their order page.</p>}
        <div className="list">
          {open.data?.map((o) => (
            <article className="item" key={o.id}>
              <div>
                <h3>Lock {rate(o.strike)} for {usdc(o.notional)}</h3>
                <p>You lock {rupiah(toRupiah(o.notional, o.strike))} and receive {usdc(o.premium)} now</p>
                <p className="muted">
                  Ends {time(o.expiry)}, work due {time(o.deadline)} · Freelancer: {o.stats.completed} completed, {o.stats.refunded} refunded
                  {o.stats.rating !== null && `, ${o.stats.rating.toFixed(1)} stars`}
                </p>
              </div>
              {me!.isSeller
                ? <button className="cta solid" disabled={busy} onClick={() => act(() => accept(o), "Option sold. The premium is in your wallet.")}>Accept</button>
                : <p className="muted"><Link href="/demo/account">Turn on the option seller role</Link> to accept</p>}
            </article>
          ))}
        </div>
      </section>

      {(me!.isSeller || !!mine.data?.length) && (
        <section>
          <h2>Options you sold</h2>
          {mine.data?.length === 0 && <p>None yet.</p>}
          <div className="list">
            {mine.data?.map((o) => {
              const call = releasable(o);
              return (
                <article className="item" key={o.id}>
                  <div>
                    <h3>Order #{o.id}: {OPTION_TEXT[o.status]}</h3>
                    <p>{rate(o.strike)} for {usdc(o.notional)}{o.status === "Active" && `, ${rupiah(o.locked)} locked`}</p>
                    <p className="muted">Premium earned: {usdc(o.premium)} · {now > o.expiry ? "Ended" : "Ends"} {time(o.expiry)}</p>
                    {o.pendingPremium !== "0" && o.status === "Active" && o.orderStatus === "Active" && (
                      <p>The freelancer offers {usdc(o.pendingPremium)} to extend it to {time(o.pendingExpiry)}.</p>
                    )}
                  </div>
                  {o.pendingPremium !== "0" && o.status === "Active" && o.orderStatus === "Active" && now <= o.expiry && (
                    <button className="cta solid" disabled={busy} onClick={() => act(
                      () => sendOption("acceptExpiry", BigInt(o.id), BigInt(o.pendingExpiry), BigInt(o.pendingPremium)),
                      "Option extended.",
                    )}>Extend</button>
                  )}
                  {call && (
                    <button className="cta" disabled={busy} onClick={() => act(() => sendOption(call, BigInt(o.id)), "Your rupiah is back in your wallet.")}>
                      Take back {call === "release" ? "rupiah" : "the excess"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
