"use client";

import type { ReactNode } from "react";
import { ease, useMotion, useScene } from "@/lib/scene";

export function MotionToggle() {
  const { on, toggle } = useMotion();
  // The server cannot know the setting of the device, so the label may differ on the first render.
  return <button type="button" className="motion" onClick={toggle} suppressHydrationWarning>{on ? "Pause animations" : "Play animations"}</button>;
}

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const one = (root: Element, selector: string) => root.querySelector<HTMLElement>(selector)!;

// ------------------------------------------------------------- USDC to rupiah

/** At Rp16,000 per USDC. */
const PAYMENTS = [["250", "4M"], ["1,000", "16M"], ["480", "7.68M"], ["125", "2M"], ["640", "10.24M"], ["900", "14.4M"]] as const;
const CROSSING = 20;
const FLOW_REST = 1.6;
const along = (i: number, t: number) => (t / CROSSING + i / PAYMENTS.length) % 1;
const left = (x: number) => `${(x * 124 - 12).toFixed(2)}%`;

/** Payments go behind the glass in dollars and come out in rupiah. */
export function Flow() {
  const ref = useScene<HTMLElement>((root) => {
    const pills = all(root, ".pill");
    return (t) =>
      pills.forEach((pill, i) => {
        const x = along(i, t);
        pill.style.left = left(x);
        pill.classList.toggle("out", x > 0.5);
      });
  }, FLOW_REST);
  return (
    <figure className="flow" ref={ref}>
      <div className="flow-track" role="img" aria-label="Payments enter the escrow in USDC and leave it as rupiah.">
        {PAYMENTS.map(([usd, idr], i) => (
          <span key={usd} className={along(i, FLOW_REST) > 0.5 ? "pill out" : "pill"} style={{ left: left(along(i, FLOW_REST)) }}>
            <b>{usd} USDC</b><b>Rp{idr}</b>
          </span>
        ))}
        <span className="pane"><i className="logo-mark" /></span>
      </div>
      <figcaption><span>Example at Rp16,000 per USDC, before fees.</span><MotionToggle /></figcaption>
    </figure>
  );
}

// --------------------------------------------------------- Waiting for an answer

const GAP = 2.3;

/** Someone keeps writing while the other side almost answers. */
export function Unanswered({ messages, label }: { messages: [day: string, text: string][]; label: string }) {
  const length = messages.length * GAP + 2.6;
  const ref = useScene<HTMLDivElement>((root) => {
    const items = all(root, ".said");
    const typing = one(root, ".reply");
    const dots = all(typing, "i");
    return (time, still) => {
      const t = time % length;
      const end = still ? 0 : ease(t, length - 0.5, length);
      items.forEach((item, i) => {
        const shown = ease(t, i * GAP + 0.2, i * GAP + 0.7);
        item.style.opacity = String(shown * (1 - end));
        item.style.transform = `translateY(${((1 - shown) * 14).toFixed(1)}px)`;
      });
      // The dots appear after every message and vanish again.
      const wait = t % GAP;
      const on = t < messages.length * GAP ? ease(wait, 0.9, 1.1) * (1 - ease(wait, 1.8, 2)) : 0;
      typing.style.opacity = String(still ? 1 : on);
      dots.forEach((dot, i) => (dot.style.transform = `translateY(${(Math.sin(t * 9 - i * 0.9) * 2.5).toFixed(1)}px)`));
    };
  }, length - 1);
  return (
    <div className="chat" ref={ref} role="img" aria-label={label}>
      {messages.map(([day, text]) => <p key={day} className="said"><small>{day}</small><span>{text}</span></p>)}
      <span className="reply"><i /><i /><i /></span>
    </div>
  );
}

// ----------------------------------------------------------------- The rules

const RULE_TIME = 5;
/** What the drawing shows for each rule. Coins run from the vault, except the first one, which fills it. */
const MOVES: { clock?: string; note: string; coins: [to: "freelancer" | "client", amount: string][] }[] = [
  { note: "1,000 USDC locked", coins: [["client", "1,000"]] },
  { clock: "Deadline", note: "Full refund, no fee", coins: [["client", "1,000"]] },
  { clock: "48 hours", note: "Paid, minus the 5% fee", coins: [["freelancer", "950"]] },
  { clock: "Arbiter", note: "Divided between them, no fee", coins: [["freelancer", "600"], ["client", "400"]] },
];
const X = { freelancer: 62, vault: 210, client: 358 };

export function Rules({ rules }: { rules: string[][] }) {
  const ref = useScene<HTMLDivElement>((root) => {
    const rows = all(root, ".rule");
    const bars = all(root, ".rule > i");
    const coins = all(root, ".coin-g");
    const words = all(root, ".coin-g text");
    const [clock, clockText, fill, vault, held, note] = [".clock-g", ".clock-g text", ".clock-fill", ".vault-g", ".held", ".note"].map((s) => one(root, s));
    const paid = { freelancer: one(root, ".paid-freelancer"), client: one(root, ".paid-client") };
    const wide = matchMedia("(min-width: 761px)");
    let current = -1;
    let since = 0;
    return (time, still) => {
      let index = Math.floor(time / RULE_TIME) % rules.length;
      if (wide.matches) {
        // Next to the list, the drawing follows the rule in the middle of the screen.
        const middle = innerHeight / 2;
        const distance = rows.map((row) => {
          const box = row.getBoundingClientRect();
          return Math.abs(box.top + box.height / 2 - middle);
        });
        index = distance.indexOf(Math.min(...distance));
      }
      if (index !== current) {
        current = index;
        since = wide.matches ? time : time - (time % RULE_TIME);
      }
      const p = still ? 0.9 : ((time - since) % RULE_TIME) / RULE_TIME;
      const { clock: name, note: text, coins: moves } = MOVES[index]!;
      const go = name ? ease(p, 0.45, 0.72) : ease(p, 0.12, 0.45);
      rows.forEach((row, i) => row.classList.toggle("on", i === index));
      bars.forEach((bar, i) => (bar.style.transform = `scaleX(${i === index ? (still ? 1 : p) : 0})`));
      clock!.style.opacity = name ? "1" : "0";
      clockText!.textContent = name ?? "";
      fill!.setAttribute("width", String(104 * Math.min(1, p / 0.42)));
      const arrived = go === 1;
      const full = index === 0 ? arrived : go === 0;
      vault!.classList.toggle("full", full);
      vault!.classList.toggle("disputed", index === 3 && full);
      held!.textContent = full ? "1,000" : "0";
      note!.textContent = text;
      note!.style.opacity = String(ease(go, 0.85, 1));
      paid.freelancer.textContent = arrived ? moves.find(([to]) => to === "freelancer")?.[1] ?? "0" : "0";
      paid.client.textContent = index === 0 ? (go > 0 ? "0" : "1,000") : arrived ? moves.find(([to]) => to === "client")?.[1] ?? "0" : "0";
      coins.forEach((coin, i) => {
        const move = moves[i];
        const seen = move && go > 0 && go < 1;
        coin.style.opacity = seen ? "1" : "0";
        if (!move) return;
        const [from, to] = index === 0 ? [X.client, X.vault] : [X.vault, X[move[0]]];
        coin.setAttribute("transform", `translate(${(from + (to - from) * go).toFixed(1)} 150)`);
        words[i]!.textContent = move[1];
      });
    };
  }, 0);
  return (
    <div className="rules-live" ref={ref}>
      <dl>
        {rules.map(([title, text]) => <div key={title} className="rule" data-reveal=""><dt>{title}</dt><dd>{text}</dd><i /></div>)}
      </dl>
      <div className="rules-stage">
        <svg viewBox="0 0 420 300" aria-hidden="true">
          <path d="M106 150H314" className="thread" />
          {(["freelancer", "client"] as const).map((who) => (
            <g key={who} transform={`translate(${X[who]} 150)`}>
              <circle r="46" className="ring" />
              <text className={`amount paid-${who}`} y="7">0</text>
              <text className="who" y="74">{who === "client" ? "Client" : "Freelancer"}</text>
            </g>
          ))}
          <g className="coin-g"><rect x="-32" y="-15" width="64" height="30" rx="15" /><text y="5" /></g>
          <g className="coin-g"><rect x="-32" y="-15" width="64" height="30" rx="15" /><text y="5" /></g>
          <g className="vault-g" transform="translate(210 150)">
            <rect x="-56" y="-52" width="104" height="104" rx="20" className="blue" />
            <rect x="-48" y="-52" width="104" height="104" rx="20" className="yellow" />
            <rect x="-52" y="-52" width="104" height="104" rx="20" className="box" />
            <text className="amount held" y="8">1,000</text>
            <text className="who" y="74">Escrow</text>
          </g>
          <g className="clock-g" transform="translate(158 52)">
            <text x="52" y="-2" />
            <rect y="10" width="104" height="7" rx="3.5" className="clock-back" />
            <rect y="10" width="104" height="7" rx="3.5" className="clock-fill" />
          </g>
          <text className="note" x="210" y="284" />
        </svg>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- The rate

const LOCKED = 16_000;
const AMOUNT = 950;
const TOP = 17_350;
const BOTTOM = 14_650;
const POINTS = 90;
const ROUND = 8;
const height = (rate: number) => ((TOP - rate) / (TOP - BOTTOM)) * 100;
/** A made-up market that ends exactly 1,000 rupiah lower or higher. */
const market = (u: number, direction: number) =>
  LOCKED + direction * 1_000 * u ** 1.4 + (1 - u) * u * (420 * Math.sin(u * 15) + 260 * Math.sin(u * 37 + 1));
const rupiah = (n: number) => `Rp${Math.round(n / 1_000) * 1_000 === n ? n.toLocaleString("en-US") : (Math.round(n / 10_000) * 10_000).toLocaleString("en-US")}`;

/** The market moves, and the locked rate stays where it is. */
export function RateChart() {
  const ref = useScene<HTMLElement>((root) => {
    const [line, gap] = [one(root, ".market-line"), one(root, ".gap")];
    const [dot, tag, sold, locked, move] = [".dot-now", ".dot-now span", ".sold", ".kept", ".best"].map((s) => one(root, s));
    return (time, still) => {
      const direction = Math.floor(time / ROUND) % 2 ? 1 : -1;
      const u = still ? 1 : Math.min(1, (time % ROUND) / 5.4);
      const count = Math.max(1, Math.round(u * POINTS));
      const points = Array.from({ length: count + 1 }, (_, i) => {
        const x = (i / count) * u;
        return `${(x * 100).toFixed(2)},${height(market(x, direction)).toFixed(2)}`;
      });
      const now = market(u, direction);
      line.setAttribute("points", points.join(" "));
      gap.setAttribute("points", `0,${height(LOCKED)} ${points.join(" ")} ${(u * 100).toFixed(2)},${height(LOCKED)}`);
      gap.classList.toggle("covered", now < LOCKED);
      dot!.style.left = `${u * 100}%`;
      dot!.style.top = `${height(now)}%`;
      dot!.classList.toggle("flip", u > 0.6);
      dot!.classList.toggle("below", now < LOCKED);
      tag!.textContent = `Market Rp${Math.round(now).toLocaleString("en-US")}`;
      sold!.textContent = rupiah(now * AMOUNT);
      locked!.textContent = rupiah(Math.max(now, LOCKED) * AMOUNT);
      move!.textContent = now < LOCKED ? "Swap at the locked rate" : "Sell at the market";
    };
  }, ROUND - 1);
  return (
    <figure className="chart" ref={ref}>
      <div className="chart-area" role="img" aria-label="The market rate falls below or rises above a rate locked at 16,000 rupiah. With the option, the freelancer always gets at least the locked rate.">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon className="gap" />
          <line x1="0" x2="100" y1={height(LOCKED)} y2={height(LOCKED)} className="locked-line blue" />
          <line x1="0" x2="100" y1={height(LOCKED)} y2={height(LOCKED)} className="locked-line" />
          <polyline className="market-line" />
        </svg>
        <span className="axis" style={{ top: `${height(LOCKED)}%` }}>Locked at Rp16,000</span>
        <span className="dot-now"><span /></span>
      </div>
      <dl className="chart-values">
        <div><dt>950 USDC at the market</dt><dd className="sold" /></div>
        <div><dt>With the option</dt><dd className="kept" /></div>
        <div><dt>Best move</dt><dd className="best" /></div>
      </dl>
      <figcaption><span>Example rates, not live ones. The premium is not deducted.</span><MotionToggle /></figcaption>
    </figure>
  );
}

// -------------------------------------------------------------- The assistant

const TYPED = "We agreed on 60% of a 1,000 USDC job. What does everyone get?";
const TALK = 11;

/** A question typed into an AI assistant that uses the MCP server. */
export function Terminal({ children }: { children?: ReactNode }) {
  const ref = useScene<HTMLDivElement>((root) => {
    const typed = one(root, ".typed");
    const lines = all(root, ".answer");
    return (time) => {
      const t = time % TALK;
      typed.textContent = TYPED.slice(0, Math.round(TYPED.length * Math.min(1, t / 2.8)));
      lines.forEach((line, i) => (line.style.opacity = String(ease(t, 3.3 + i * 0.9, 3.7 + i * 0.9) * (1 - ease(t, TALK - 0.5, TALK)))));
    };
  }, TALK - 1);
  return (
    <div className="terminal" ref={ref}>
      <div role="img" aria-label={`Someone asks an AI assistant: ${TYPED} It calls the calculate_payout tool and answers: the freelancer gets 570 USDC, the client gets 400 USDC back, and the fee is 30 USDC.`}>
        <p className="ask">&gt; <span className="typed">{TYPED}</span><i className="caret" /></p>
        <p className="answer tool">calculate_payout(price: 1000, outcome: &quot;settled&quot;, freelancer_share: 600)</p>
        <p className="answer">Freelancer <b>570 USDC</b></p>
        <p className="answer">Client gets back <b>400 USDC</b></p>
        <p className="answer">Vaultix fee <b>30 USDC</b></p>
      </div>
      {children}
    </div>
  );
}
