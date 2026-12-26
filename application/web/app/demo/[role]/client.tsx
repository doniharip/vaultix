"use client";

import {
  accepted, advance, ARBITER_SHARE, decided, deliveryDay, deposited, part, PROPOSAL, settled, USDC,
} from "@/lib/play";
import { stars, usdc } from "@/lib/format";
import { AddressField, Done, Form, type PlayProps } from "./parts";

const SAMPLE_OWN = "0xC11e000000000000000000000000000000000002";
const OFFERS = [
  { who: "Freelancer A", about: "Logos and brand systems", order: { title: "Logo and brand kit", category: "Design", price: 1_000n * USDC, days: 14 }, files: "Logo in SVG and PNG, colour palette and a one-page guide." },
  { who: "Freelancer B", about: "Reels and product demos", order: { title: "Product demo video", category: "Video editing", price: 600n * USDC, days: 7 }, files: "One 60 second video in 1080p, with subtitles." },
  { who: "Freelancer C", about: "English and Indonesian articles", order: { title: "Three blog articles", category: "Writing", price: 300n * USDC, days: 5 }, files: "Three articles of about 800 words each." },
];
const offerOf = (s: PlayProps["s"]) => OFFERS.find((o) => o.order.title === s.order?.title)!;

export function ClientPlay(props: PlayProps) {
  switch (props.s.stage) {
    case "": return <Choose {...props} />;
    case "address": return <Address {...props} />;
    case "deposit": return <Deposit {...props} />;
    case "check": return <Check {...props} />;
    case "dispute": return <Dispute {...props} />;
    default: return <End {...props} />;
  }
}

function Choose({ s, go }: PlayProps) {
  return (
    <section>
      <h2>Choose a freelancer</h2>
      <p>You need something made. Pick who you want to work with.</p>
      <div className="list">
        {OFFERS.map(({ who, about, order }) => (
          <article className="item" key={who}>
            <div>
              <h3>{who}</h3>
              <p>{about}</p>
              <p className="muted">{order.title} · {usdc(order.price)} · {order.days} days</p>
            </div>
            <button className="cta" aria-label={`Choose ${who}`} onClick={() => go(advance(s, { step: 1, stage: "address", order }, []))}>Choose</button>
          </article>
        ))}
      </div>
    </section>
  );
}

function Address({ s, go }: PlayProps) {
  const { who } = offerOf(s);
  return (
    <section>
      <h2>Give {who} your wallet address</h2>
      <p>The freelancer needs it to create an order that only you can pay.</p>
      <p className="warn">In a real deal you send your address in a private chat, such as WhatsApp or Telegram. An address is safe to share. Your private key and recovery phrase never are.</p>
      <Form onData={() => go(advance(s, { step: 2, stage: "deposit" }, [
        { by: "client", text: "shared a wallet address" },
        { by: "freelancer", call: "createOrder", text: `created the order for ${usdc(s.order!.price)}` },
      ]))}>
        <AddressField label="Your wallet address" sample={SAMPLE_OWN} />
        <button className="cta solid">Send to the freelancer</button>
      </Form>
    </section>
  );
}

function Deposit({ s, go }: PlayProps) {
  const { title, category, price, days } = s.order!;
  const { who, files } = offerOf(s);
  return (
    <section>
      <h2>Read the agreement and pay</h2>
      <dl>
        <dt>Freelancer</dt><dd>{who}</dd>
        <dt>Type of work</dt><dd>{category}</dd>
        <dt>Deliverable</dt><dd>{title}. {files}</dd>
        <dt>Price</dt><dd>{usdc(price)}</dd>
        <dt>Time to finish</dt><dd>{days} days after your deposit</dd>
      </dl>
      <p>The freelancer cannot touch your payment until you accept the work. If nothing arrives by the deadline, you can take all of it back.</p>
      <button className="cta solid" onClick={() => go(advance(s, { step: 3, stage: "check" }, [
        deposited(price),
        { by: "freelancer", day: deliveryDay(days), call: "submitWork", text: "delivered the work" },
      ]))}>Accept and deposit {usdc(price)}</button>
    </section>
  );
}

function Check({ s, go }: PlayProps) {
  const { price } = s.order!;
  const day = s.day + 1;
  return (
    <section>
      <h2>Check the result</h2>
      <p>You have 48 hours. If you do nothing, the freelancer is paid automatically.</p>
      <div className="proposal">
        <h3>Delivered files</h3>
        <p>{offerOf(s).files}</p>
      </div>
      <Form onData={(f) => {
        const given = Number(f.get("stars"));
        go(advance(s, { step: 4, stage: "end", ending: "accepted" }, [{ ...accepted(price), day }, { by: "client", text: `rated the freelancer ${given} out of 5` }]));
      }}>
        <h3>Happy with it?</h3>
        <label>Rating<select name="stars" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {stars(n)}</option>)}</select></label>
        <button className="cta solid">Accept and pay the freelancer</button>
      </Form>
      <Form onData={() => go(advance(s, { step: 3, stage: "dispute" }, [
        { by: "client", day, call: "rejectWork", text: "rejected the work. The payment stays locked" },
        { by: "freelancer", day, call: "proposeSettlement", text: `proposed a split: ${PROPOSAL}% of the price for the freelancer` },
      ]))}>
        <h3>Something wrong?</h3>
        <label>What does not match the agreement?<textarea name="reason" required minLength={10} maxLength={500} placeholder="Example: two of the files are missing" /></label>
        <button className="cta">Reject and open a dispute</button>
      </Form>
    </section>
  );
}

function Dispute({ s, go }: PlayProps) {
  const { price } = s.order!;
  const share = part(price, PROPOSAL);
  const awarded = part(price, ARBITER_SHARE);
  return (
    <section>
      <h2>Settle the dispute</h2>
      <p>Your payment is still locked. You and the freelancer agree on a split, or the arbiter decides.</p>
      <div className="proposal">
        <h3>The freelancer&apos;s proposal</h3>
        <p>You get {usdc(price - share)} back. The other {usdc(share)} pays for the work.</p>
        <button className="cta solid" onClick={() => go(advance(s, { step: 4, stage: "end", ending: "settled" }, [{ ...settled("client", price, share), day: s.day + 1 }]))}>Accept this split</button>
      </div>
      <div className="proposal">
        <h3>Let the arbiter decide</h3>
        <p>The arbiter reads the agreement, the files and both explanations. The decision is final.</p>
        <button className="cta" onClick={() => go(advance(s, { step: 4, stage: "end", ending: "decided" }, [{ ...decided(price, awarded), day: s.day + 3 }]))}>Send to the arbiter</button>
      </div>
    </section>
  );
}

function End({ s, restart }: PlayProps) {
  const { price } = s.order!;
  const back = { accepted: 0n, settled: price - part(price, PROPOSAL), decided: price - part(price, ARBITER_SHARE) }[s.ending]!;
  return (
    <Done title={s.ending === "accepted" ? "The work is yours" : "The dispute is closed"} restart={restart}>
      <dl>
        <dt>You deposited</dt><dd>{usdc(price)}</dd>
        <dt>You got back</dt><dd>{usdc(back)}</dd>
        <dt>You paid for the work</dt><dd>{usdc(price - back)}</dd>
      </dl>
      <p>{s.ending === "accepted"
        ? "The platform fee comes out of the freelancer's part, so you paid exactly the agreed price."
        : s.ending === "settled"
          ? "The split was paid the moment you accepted it. No arbiter was needed."
          : "The arbiter can only divide the payment between you and the freelancer, and never takes a part of it."}</p>
    </Done>
  );
}
