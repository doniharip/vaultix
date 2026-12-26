"use client";

import { useState } from "react";
import { parseRate, parseUsdc, rate, rupiah, toRupiah, usdc } from "@/lib/format";
import {
  accepted, advance, ARBITER_SHARE, cover, decided, deliveryDay, deposited, ended, net, part, PROPOSAL, settled, shrunk, START_RATE, swapped, USDC,
  type Option, type State,
} from "@/lib/play";
import { AddressField, Compare, Done, Form, RateField, readRate, type PlayProps } from "./parts";

const SAMPLE_CLIENT = "0xC11e000000000000000000000000000000000001";
const TERMS = [[3, "3 days after the deadline"], [14, "14 days after the deadline, safer if there is a dispute"]] as const;

export function FreelancerPlay(props: PlayProps) {
  switch (props.s.stage) {
    case "": return <Create {...props} />;
    case "protect": return <Protect {...props} />;
    case "deliver": return <Deliver {...props} />;
    case "answer": return <Answer {...props} />;
    case "dispute": return <Dispute {...props} />;
    case "swap": return <Swap {...props} />;
    default: return <End {...props} />;
  }
}

function Create({ s, go }: PlayProps) {
  const [price, setPrice] = useState("1000");
  let receive = 0n;
  try {
    receive = net(parseUsdc(price));
  } catch {
    // Still typing. The form explains the problem when it is sent.
  }
  return (
    <section>
      <h2>Create the order</h2>
      <p className="warn">Before this step, the client found your profile and messaged you privately through the phone number or social media listed there. You agreed on the job in that chat, and the client sent you their wallet address.</p>
      <p>Now put the agreement on record. You deposit nothing.</p>
      <Form wide onData={(f) => {
        const amount = parseUsdc(price);
        if (amount < USDC || amount > 10_000n * USDC) throw new Error("In this demo the price can be from 1 to 10,000 USDC");
        const order = { title: String(f.get("title")).trim(), category: String(f.get("category")), price: amount, days: Number(f.get("days")) };
        go(advance(s, { step: 1, stage: "protect", order }, [
          { by: "freelancer", call: "createOrder", text: `created the order for ${usdc(amount)}` },
          deposited(amount),
        ]));
      }}>
        <AddressField label="Client wallet address" sample={SAMPLE_CLIENT} />
        <p className="muted full">Paste the address the client sent you in the private chat. For this demo, you can use the sample.</p>
        <label>Type of work<select name="category">{["Design", "Web development", "Writing", "Video editing", "Marketing"].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>What you will deliver<input name="title" required minLength={3} maxLength={80} defaultValue="Logo and brand kit" /></label>
        <label>Price (USDC)<input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required />
          {receive > 0n && <span className="muted">You receive {usdc(receive)} after the 5% fee.</span>}
        </label>
        <label>Time to finish (days)<input name="days" type="number" min={3} max={90} defaultValue={14} required /><span className="muted">Counted from the client&apos;s deposit.</span></label>
        <div className="full"><button className="cta solid">Create order</button></div>
      </Form>
    </section>
  );
}

function Protect({ s, go }: PlayProps) {
  const { price, days } = s.order!;
  const notional = net(price);
  const [strike, setStrike] = useState(String(START_RATE));
  const locked = readRate(strike);
  return (
    <section>
      <h2>Protect your rate</h2>
      <p>The payment is safe in escrow. It is in USDC, so its value in rupiah can still change before you are paid.</p>
      <p>Pay a small premium now, and an option seller locks enough rupiah to swap your {usdc(notional)} at a fixed rate. You can use it, but you never have to.</p>
      <Form onData={(f) => {
        const premium = parseUsdc(String(f.get("premium")));
        const perUsdc = parseRate(strike);
        if (perUsdc < 10_000n || perUsdc > 25_000n) throw new Error("In this demo the rate can be from 10,000 to 25,000");
        if (premium === 0n) throw new Error("The premium has to be more than 0");
        if (premium > s.balances.usdc.freelancer) throw new Error(`You have ${usdc(s.balances.usdc.freelancer)} for the premium`);
        const option: Option = { strike: perUsdc, premium, notional, ends: days + Number(f.get("term")) };
        const rupiahLocked = cover(notional, perUsdc);
        go(advance(s, { step: 2, stage: "deliver", option }, [
          { by: "freelancer", day: 1, call: "requestOption", text: `asked for ${rate(strike.replaceAll(",", ""))} per USDC and offered a premium of ${usdc(premium)}` },
          { by: "option-seller", day: 1, call: "acceptOption", text: `accepted, received the premium and locked ${rupiah(rupiahLocked)}`, moves: [["usdc", "freelancer", "seller", premium], ["idr", "seller", "lock", rupiahLocked]] },
        ]));
      }}>
        <label>Rate to lock (rupiah per USDC)<input value={strike} onChange={(e) => setStrike(e.target.value)} inputMode="numeric" required />
          {locked && <span className="muted">You could swap your payment for {rupiah(toRupiah(notional, locked))}.</span>}
        </label>
        <label>Premium (USDC)<input name="premium" inputMode="decimal" required defaultValue={Number(part(notional, 2n)) / 1e6} /><span className="muted">The seller keeps it, whatever happens later.</span></label>
        <fieldset className="choices">
          <legend>The option ends</legend>
          {TERMS.map(([value, label], i) => <label className="row" key={value}><input type="radio" name="term" value={value} defaultChecked={i === 0} />{label}</label>)}
        </fieldset>
        <div className="buttons">
          <button className="cta solid">Pay the premium</button>
          <button type="button" className="cta" onClick={() => go(advance(s, { step: 2, stage: "deliver" }, [{ by: "freelancer", day: 1, text: "continued without an option" }]))}>Continue without an option</button>
        </div>
      </Form>
    </section>
  );
}

function Deliver({ s, go }: PlayProps) {
  const { title, days } = s.order!;
  return (
    <section>
      <h2>Deliver the work</h2>
      <p>Your job is: {title}. Hand it in before day {days}. After that, the client can take all of the payment back.</p>
      <Form onData={() => go(advance(s, { step: 3, stage: "answer" }, [
        { by: "freelancer", day: deliveryDay(days), call: "submitWork", text: "delivered the work" },
      ]))}>
        <label>Link to the files, and a note for the client<textarea name="proof" required maxLength={500} defaultValue="https://example.com/files. Everything we agreed on is in this folder." /></label>
        <button className="cta solid">Deliver</button>
      </Form>
    </section>
  );
}

function Answer({ s, go }: PlayProps) {
  const { price } = s.order!;
  const day = s.day + 1;
  return (
    <section>
      <h2>The client checks your work</h2>
      <p>The client has 48 hours. If they stay silent, you are paid automatically.</p>
      <p>You choose how the client answers, so you can try both outcomes.</p>
      <div className="buttons">
        <button className="cta solid" onClick={() => go(advance(s, { step: 4, stage: "swap", paid: net(price) }, [{ ...accepted(price), day }]))}>The client accepts</button>
        <button className="cta" onClick={() => go(advance(s, { step: 3, stage: "dispute" }, [
          { by: "client", day, call: "rejectWork", text: "rejected the work. The payment stays locked" },
          { by: "client", day, call: "proposeSettlement", text: `proposed a split: ${PROPOSAL}% of the price for the freelancer` },
        ]))}>The client rejects it</button>
      </div>
    </section>
  );
}

function Dispute({ s, go }: PlayProps) {
  const { price } = s.order!;
  const share = part(price, PROPOSAL);
  const close = (paid: bigint, happening: ReturnType<typeof decided>, day: number) =>
    go(advance(s, { step: 4, stage: "swap", paid }, [{ ...happening, day }, ...shrunk(s.option, paid)]));
  return (
    <section>
      <h2>Settle the dispute</h2>
      <p>Nobody can take the payment alone. You and the client agree on a split, or the arbiter decides.</p>
      <div className="proposal">
        <h3>The client&apos;s proposal</h3>
        <p>You receive {usdc(net(share))} after the fee. The client gets {usdc(price - share)} back.</p>
        <button className="cta solid" onClick={() => close(net(share), settled("freelancer", price, share), s.day + 1)}>Accept this split</button>
      </div>
      <Form onData={() => {
        const awarded = part(price, ARBITER_SHARE);
        close(awarded, decided(price, awarded), s.day + 3);
      }}>
        <h3>Or let the arbiter decide</h3>
        <label>Explain why you should be paid<textarea name="reason" required minLength={10} maxLength={500} defaultValue="Every file in the agreement was delivered on time." /></label>
        <button className="cta">Send to the arbiter</button>
      </Form>
    </section>
  );
}

function Swap({ s, go }: PlayProps) {
  const [value, setValue] = useState(String(START_RATE));
  const market = readRate(value);
  const { option, paid } = s;
  const finish = (ending: string, happenings: Parameters<typeof advance>[2]) => go(advance(s, { step: 5, stage: "end", rate: market!, ending }, happenings));
  const swapFirst = !!option && !!market && market < option.strike;
  return (
    <section>
      <h2>{option ? "Swap or keep your USDC" : "See what your USDC is worth"}</h2>
      <p>You received {usdc(paid)}. Now the rupiah rate has moved. Choose where it went.</p>
      <RateField value={value} onChange={setValue} />
      {!market && <p className="bad">Enter a rate from 1,000 to 100,000.</p>}
      {market && option && (
        <>
          <Compare amount={paid} strike={option.strike} market={market} />
          <div className="buttons">
            <button className={swapFirst ? "cta solid" : "cta"} onClick={() => finish("swapped", [swapped(option, paid)])}>Swap at {rate(String(option.strike))}</button>
            <button className={swapFirst ? "cta" : "cta solid"} onClick={() => finish("kept", [{ by: "freelancer", text: "kept the USDC" }, ended(option, paid)])}>Keep USDC and let the option end</button>
          </div>
        </>
      )}
      {market && !option && (
        <>
          <p>At the market it is worth <strong>{rupiah(toRupiah(paid, market))}</strong>. Without an option, this is the only rate you can get.</p>
          <button className="cta solid" onClick={() => finish("plain", [{ by: "freelancer", text: "kept the USDC" }])}>Finish</button>
        </>
      )}
    </section>
  );
}

function End({ s, restart }: PlayProps) {
  const market = toRupiah(s.paid, s.rate);
  const option = s.option;
  const locked = option ? toRupiah(s.paid, option.strike) : 0n;
  const received = s.ending === "swapped" ? locked : market;
  const difference = locked - market;
  return (
    <Done title="The deal is finished" restart={restart}>
      <dl>
        <dt>You were paid</dt><dd>{usdc(s.paid)}</dd>
        {option && <><dt>Premium you paid</dt><dd>{usdc(option.premium)}, about {rupiah(toRupiah(option.premium, s.rate))}</dd></>}
        <dt>{s.ending === "swapped" ? "Rupiah from the swap" : "Worth at the market"}</dt><dd>{rupiah(received)}</dd>
      </dl>
      {s.ending === "swapped" && (
        <p>{difference > 0n
          ? `The swap paid ${rupiah(difference)} more than the market.`
          : difference < 0n
            ? `The market would have paid ${rupiah(-difference)} more. When the rate rises, it is better to let the option end.`
            : "The market would have paid the same."}</p>
      )}
      {s.ending === "kept" && (
        <p>{difference > 0n
          ? `The option would have paid ${rupiah(difference)} more. When the rate falls, it is better to swap.`
          : "You keep the higher market rate and only lose the premium, like insurance you did not need."} Vaultix does not sell USDC. You do that yourself, for example on an exchange.</p>
      )}
      {s.ending === "plain" && <p>{s.rate < START_RATE ? "The rate fell and nothing covered the difference. An option would have." : "You took the risk of the rate yourself and saved the premium."}</p>}
    </Done>
  );
}
