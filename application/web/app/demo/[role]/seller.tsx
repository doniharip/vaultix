"use client";

import { useState } from "react";
import { parseRate, rate, rupiah, toRupiah, usdc } from "@/lib/format";
import {
  accepted, advance, ARBITER_SHARE, cover, decided, deliveryDay, ended, net, part, RP, shrunk, START_RATE, swapped, USDC,
  type Happening, type Order, type State,
} from "@/lib/play";
import { Done, Form, RateField, readRate, type PlayProps } from "./parts";

const REQUESTS: { who: string; order: Order; strike: bigint; premium: bigint; ends: number }[] = [
  { who: "Freelancer A", order: { title: "Logo and brand kit", category: "Design", price: 1_000n * USDC, days: 14 }, strike: 16_000n, premium: 20n * USDC, ends: 20 },
  { who: "Freelancer C", order: { title: "Three blog articles", category: "Writing", price: 500n * USDC, days: 10 }, strike: 15_800n, premium: 8n * USDC, ends: 14 },
  { who: "Freelancer B", order: { title: "Online shop", category: "Web development", price: 2_000n * USDC, days: 30 }, strike: 16_200n, premium: 45n * USDC, ends: 44 },
];

export function SellerPlay(props: PlayProps) {
  switch (props.s.stage) {
    case "": return <Prepare {...props} />;
    case "requests": return <Requests {...props} />;
    case "wait": return <Wait {...props} />;
    case "rate": return <Rate {...props} />;
    default: return <End {...props} />;
  }
}

function Prepare({ s, go }: PlayProps) {
  return (
    <section>
      <h2>Prepare your rupiah</h2>
      <p>You promise to buy USDC from a freelancer at a fixed rate. To prove you can pay, your rupiah is locked in the contract until the option ends.</p>
      <p>In return, the freelancer pays you a premium that you always keep.</p>
      <Form onData={(f) => {
        const amount = parseRate(String(f.get("amount")));
        if (amount < 1_000_000n || amount > 100_000_000n) throw new Error("In this demo you can use from 1,000,000 to 100,000,000 rupiah");
        const ready: State = { ...s, balances: { ...s.balances, idr: { ...s.balances.idr, seller: amount * RP } } };
        go(advance(ready, { step: 1, stage: "requests" }, []));
      }}>
        <label>How much rupiah do you have ready?<input name="amount" inputMode="numeric" required defaultValue="20,000,000" /><span className="muted">Nothing is locked yet.</span></label>
        <button className="cta solid">See the requests</button>
      </Form>
    </section>
  );
}

function Requests({ s, go }: PlayProps) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const mine = s.balances.idr.seller;
  const open = REQUESTS.filter(({ who }) => !skipped.includes(who));
  return (
    <section>
      <h2>Accept or skip a request</h2>
      <p>You have {rupiah(mine)}. Each request needs all of its rupiah locked at once.</p>
      <p className="warn">If the dollar falls a lot, you can lose more than the premium you earn.</p>
      {open.length === 0 && <p>You skipped every request. Nothing was locked and you lost nothing.</p>}
      <div className="list">
        {open.map(({ who, order, strike, premium, ends }) => {
          const notional = net(order.price);
          const locked = cover(notional, strike);
          return (
            <article className="item request" key={who}>
              <div>
                <h3>{who} pays you {usdc(premium)}</h3>
                <p>You lock {rupiah(locked)} to buy up to {usdc(notional)} at {rate(String(strike))}.</p>
                <p className="muted">Work is due on day {order.days} · Option ends on day {ends}</p>
                {locked > mine && <p className="bad">You need {rupiah(locked - mine)} more for this one.</p>}
              </div>
              <div className="buttons">
                <button className="cta solid" aria-label={`Accept ${who}`} disabled={locked > mine} onClick={() => {
                  // The client has already paid into escrow before a freelancer can ask for an option.
                  const ready: State = { ...s, balances: { ...s.balances, usdc: { ...s.balances.usdc, escrow: order.price, freelancer: premium } } };
                  go(advance(ready, { step: 2, stage: "wait", order, option: { strike, premium, notional, ends } }, [
                    { by: "option-seller", day: 1, call: "acceptOption", text: `accepted, received ${usdc(premium)} and locked ${rupiah(locked)}`, moves: [["usdc", "freelancer", "seller", premium], ["idr", "seller", "lock", locked]] },
                  ]));
                }}>Accept</button>
                <button className="cta" aria-label={`Skip ${who}`} onClick={() => setSkipped([...skipped, who])}>Skip</button>
              </div>
            </article>
          );
        })}
      </div>
      {skipped.length > 0 && <button className="cta" onClick={() => setSkipped([])}>Show every request again</button>}
    </section>
  );
}

function Wait({ s, go }: PlayProps) {
  const { price, days } = s.order!;
  const share = part(price, ARBITER_SHARE);
  const delivered: Happening = { by: "freelancer", day: deliveryDay(days), call: "submitWork", text: "delivered the work" };
  const day = deliveryDay(days) + 1;
  return (
    <section>
      <h2>Wait for the job to finish</h2>
      <p>The premium is already yours. You have nothing to do while the freelancer works, and you take no part in a dispute.</p>
      <p>You choose how the job ends, so you can try each outcome.</p>
      <div className="buttons">
        <button className="cta solid" onClick={() => go(advance(s, { step: 3, stage: "rate", paid: net(price) }, [delivered, { ...accepted(price), day }]))}>The client accepts the work</button>
        <button className="cta" onClick={() => go(advance(s, { step: 3, stage: "rate", paid: share }, [
          delivered,
          { by: "client", day, call: "rejectWork", text: "rejected the work" },
          { ...decided(price, share), day: day + 3 },
          ...shrunk(s.option, share),
        ]))}>The job ends in a dispute</button>
        <button className="cta" onClick={() => go(advance(s, { step: 4, stage: "end", ending: "refunded" }, [
          { by: "client", day: days + 1, call: "claimRefund", text: `took back ${usdc(price)}, because nothing was delivered in time`, moves: [["usdc", "escrow", "client", price]] },
          ...shrunk(s.option, 0n),
        ]))}>The client is refunded</button>
      </div>
    </section>
  );
}

function Rate({ s, go }: PlayProps) {
  const [value, setValue] = useState(String(START_RATE));
  const market = readRate(value);
  const option = s.option!;
  const swaps = !!market && market < option.strike;
  return (
    <section>
      <h2>See where the rate goes</h2>
      <p>The freelancer was paid {usdc(s.paid)} and can still use the option. Their choice depends on the market rate.</p>
      <RateField value={value} onChange={setValue} />
      {market ? (
        <>
          <p>{swaps
            ? `The market pays less than ${rate(String(option.strike))}, so the freelancer will swap with you.`
            : `The market pays at least ${rate(String(option.strike))}, so the freelancer will not need your rupiah.`}</p>
          <button className="cta solid" onClick={() => go(advance(s, { step: 4, stage: "end", rate: market, ending: swaps ? "swapped" : "unused" },
            swaps ? [swapped(option, s.paid)] : [ended(option, s.paid)]))}>Continue</button>
        </>
      ) : <p className="bad">Enter a rate from 1,000 to 100,000.</p>}
    </section>
  );
}

function End({ s, restart }: PlayProps) {
  const option = s.option!;
  const premium = toRupiah(option.premium, s.rate);
  const swap = s.ending === "swapped";
  const loss = swap ? toRupiah(s.paid, option.strike) - toRupiah(s.paid, s.rate) : 0n;
  const result = premium - loss;
  return (
    <Done title="The option is closed" restart={restart}>
      <dl>
        <dt>Premium you earned</dt><dd>{usdc(option.premium)}, about {rupiah(premium)}</dd>
        {swap && <><dt>You bought</dt><dd>{usdc(s.paid)} for {rupiah(toRupiah(s.paid, option.strike))}</dd><dt>Worth at the market</dt><dd>{rupiah(toRupiah(s.paid, s.rate))}</dd></>}
        <dt>Your result</dt><dd className={result >= 0n ? "good" : "bad"}>{result >= 0n ? "Profit" : "Loss"} of about {rupiah(result >= 0n ? result : -result)}</dd>
      </dl>
      <p>{swap
        ? result >= 0n ? "You paid more than the market for the USDC, but the premium covered it." : "You paid more than the market for the USDC, and the premium did not cover it. This is the risk you are paid for."
        : s.ending === "refunded"
          ? "The freelancer was not paid, so there was nothing to swap. You got all of your rupiah back and kept the premium."
          : "The freelancer sold at the market instead. You got your rupiah back and kept the premium."}</p>
    </Done>
  );
}
