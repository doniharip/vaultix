"use client";

import { useState } from "react";
import { parseUsdc, usdc } from "@/lib/format";
import { advance, decided, part, USDC, type Order, type State } from "@/lib/play";
import { Done, Form, type PlayProps } from "./parts";

const CASES: { order: Order; agreed: string; files: string; client: string; freelancer: string }[] = [
  {
    order: { title: "Logo and brand kit", category: "Design", price: 1_000n * USDC, days: 14 },
    agreed: "Logo in SVG and PNG, plus a colour palette.",
    files: "logo.png and palette.pdf. There is no SVG file.",
    client: "The agreement says SVG and PNG. I only received the PNG, so I cannot print the logo on a banner.",
    freelancer: "The logo and the palette are finished and look exactly like the approved sketch. Only the SVG export is missing.",
  },
  {
    order: { title: "Product demo video", category: "Video editing", price: 600n * USDC, days: 7 },
    agreed: "One 60 second video in 1080p, with one round of changes.",
    files: "demo-v2.mp4, 60 seconds, 1080p.",
    client: "I do not like the music anymore. I want all of my money back.",
    freelancer: "I already changed the music once, as agreed. The video matches everything in the agreement.",
  },
];
const caseOf = (s: State) => CASES.find((c) => c.order.title === s.order?.title)!;

export function ArbiterPlay(props: PlayProps) {
  switch (props.s.stage) {
    case "": return <Cases {...props} />;
    case "decide": return <Decide {...props} />;
    default: return <End {...props} />;
  }
}

function Cases({ s, go }: PlayProps) {
  return (
    <section>
      <h2>Open a dispute</h2>
      <p>The client rejected the work, and both sides could not agree on a split. They need your decision.</p>
      <div className="list">
        {CASES.map(({ order }) => (
          <article className="item" key={order.title}>
            <div>
              <h3>{order.title}</h3>
              <p className="muted">{order.category} · {usdc(order.price)} in escrow</p>
            </div>
            <button className="cta" aria-label={`Open ${order.title}`} onClick={() => {
              const ready: State = { ...s, day: order.days + 1, balances: { ...s.balances, usdc: { ...s.balances.usdc, escrow: order.price } } };
              go(advance(ready, { step: 1, stage: "decide", order }, []));
            }}>Open</button>
          </article>
        ))}
      </div>
    </section>
  );
}

function Decide({ s, go }: PlayProps) {
  const { price } = s.order!;
  const { agreed, files, client, freelancer } = caseOf(s);
  const [value, setValue] = useState("");
  let share: bigint | null = null;
  try {
    const amount = parseUsdc(value);
    if (amount <= price) share = amount;
  } catch {
    // Nothing usable typed yet.
  }
  return (
    <section>
      <h2>Read both sides, then decide</h2>
      <dl>
        <dt>Agreement</dt><dd>{agreed}</dd>
        <dt>Delivered</dt><dd>{files}</dd>
        <dt>Client</dt><dd>{client}</dd>
        <dt>Freelancer</dt><dd>{freelancer}</dd>
      </dl>
      <Form onData={(f) => {
        if (share === null) throw new Error(`Enter an amount from 0 to ${usdc(price)}`);
        go(advance(s, { step: 2, stage: "end", paid: share, ending: String(f.get("reason")).trim() }, [decided(price, share)]));
      }}>
        <label>USDC for the freelancer (up to {usdc(price)})<input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" required /></label>
        <div className="buttons">
          {[["Nothing", 0n], ["Half", 50n], ["Everything", 100n]].map(([label, percent]) => (
            <button type="button" className="cta" key={String(label)} onClick={() => setValue(String(Number(part(price, percent as bigint)) / 1e6))}>{String(label)}</button>
          ))}
        </div>
        {share !== null && <p>The freelancer receives {usdc(share)} and the client gets {usdc(price - share)} back.</p>}
        <label>Your reason, shown to both sides<textarea name="reason" required minLength={10} maxLength={500} placeholder="Example: most of the work matches the agreement, but one file is missing" /></label>
        <button className="cta solid">Decide</button>
      </Form>
    </section>
  );
}

function End({ s, restart }: PlayProps) {
  const { price } = s.order!;
  return (
    <Done title="The dispute is closed" restart={restart}>
      <dl>
        <dt>Freelancer received</dt><dd>{usdc(s.paid)}</dd>
        <dt>Client got back</dt><dd>{usdc(price - s.paid)}</dd>
        <dt>Your reason</dt><dd>{s.ending}</dd>
      </dl>
      <p>The payment moved the moment you decided, and it cannot be changed. You can only divide it between the two sides, never send it to yourself or anyone else.</p>
    </Done>
  );
}
