"use client";

import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { ease, useScene } from "@/lib/scene";

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const one = (root: Element, selector: string) => root.querySelector<HTMLElement>(selector)!;

// ------------------------------------------------------------- USDC to rupiah

const PAYMENTS = [250, 1_000, 480, 125, 640, 900];
/** Used until the market rate is known, and when the backend does not answer. */
const EXAMPLE_RATE = 16_000;
const CROSSING = 20;
const FLOW_START = 1.6;
const along = (i: number, t: number) => ((t + FLOW_START) / CROSSING + i / PAYMENTS.length) % 1;
const left = (x: number) => `${(x * 124 - 12).toFixed(2)}%`;

/** Payments go behind the glass in dollars and come out in rupiah, at the market rate of today. */
export function Flow() {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    let gone = false;
    api<{ rate: number | null }>("/rate").then((r) => !gone && setRate(r.rate), () => {});
    return () => {
      gone = true;
    };
  }, []);
  const ref = useScene<HTMLElement>((root) => {
    const pills = all(root, ".pill");
    return (t) =>
      pills.forEach((pill, i) => {
        const x = along(i, t);
        pill.style.left = left(x);
        pill.classList.toggle("out", x > 0.5);
      });
  });
  const used = rate ?? EXAMPLE_RATE;
  return (
    <figure className="flow" ref={ref}>
      <div className="flow-track" role="img" aria-label="Payments enter the escrow in USDC and leave it as rupiah.">
        {PAYMENTS.map((usd, i) => (
          <span key={usd} className={along(i, 0) > 0.5 ? "pill out" : "pill"} style={{ left: left(along(i, 0)) }}>
            <b>{usd.toLocaleString("en-US")} USDC</b><b>Rp{((usd * used) / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 })}M</b>
          </span>
        ))}
        <span className="pane"><i className="logo-mark" /></span>
      </div>
      <figcaption>{rate ? "Market rate today" : "Example"}: Rp{used.toLocaleString("en-US")} per USDC. Fees are not deducted.</figcaption>
    </figure>
  );
}

// --------------------------------------------------------- Waiting for an answer

const GAP = 2.3;
/** How long the ending stays, after the last message was ignored. */
const ENDING = 4.5;

export interface Story {
  /** Describes the whole scene for people who cannot see it. */
  label: string;
  messages: [day: string, text: string][];
  ending: [title: string, text: string];
  /** Only with Vaultix: the time limit that runs while nobody answers, and what the writer receives after it. */
  escrow?: { limit: string; pays: string };
}

const lengthOf = (story: Story) => story.messages.length * GAP + ENDING + (story.escrow ? 1.2 : 0);

/** Someone writes and the other side almost answers. With an escrow, its clock runs meanwhile and then it pays. */
function storyDrawer(root: HTMLElement, { messages, escrow }: Story, length: number) {
  const items = all(root, ".said");
  const ignored = all(root, ".ignored");
  const [ending, typing] = [one(root, ".ending"), one(root, ".reply")];
  const dots = all(typing, "i");
  const hold = escrow && {
    box: one(root, ".hold-box"),
    held: one(root, ".hold-box b"),
    limit: one(root, ".hold-limit"),
    bar: one(root, ".hold-limit i"),
    coin: one(root, ".hold-coin"),
    got: one(root, ".hold-you b"),
    you: one(root, ".hold-you"),
  };
  const asked = messages.length * GAP;
  return (t: number) => {
    root.style.opacity = String(ease(t, 0, 0.4) * (1 - ease(t, length - 0.5, length)));
    items.forEach((item, i) => {
      const shown = ease(t, i * GAP + 0.2, i * GAP + 0.7);
      item.style.opacity = String(shown);
      item.style.transform = `translateY(${((1 - shown) * 14).toFixed(1)}px)`;
    });
    // Once the dots stop, it is clear that this message gets no answer.
    ignored.forEach((mark, i) => (mark.style.opacity = String(ease(t, i * GAP + 1.9, i * GAP + 2.2))));
    // The dots appear after every message and vanish again.
    const wait = t % GAP;
    typing.style.opacity = String(t < asked ? ease(wait, 0.9, 1.1) * (1 - ease(wait, 1.8, 2)) : 0);
    dots.forEach((dot, i) => (dot.style.transform = `translateY(${(Math.sin(t * 9 - i * 0.9) * 2.5).toFixed(1)}px)`));

    let end = asked + 0.1;
    if (hold) {
      const go = ease(t, asked + 0.2, asked + 1.2);
      hold.bar.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - 0.7) / (asked - 0.6))).toFixed(4)})`;
      hold.limit.style.opacity = String(1 - ease(go, 0, 0.2));
      hold.coin.style.opacity = go > 0 && go < 1 ? "1" : "0";
      hold.coin.style.left = `${(go * 100).toFixed(2)}%`;
      hold.box.classList.toggle("full", go === 0);
      hold.held.textContent = go === 0 ? "1,000" : "0";
      hold.you.classList.toggle("full", go === 1);
      hold.got.textContent = go === 1 ? escrow.pays : "0";
      end = asked + 1.2;
    }
    const over = ease(t, end, end + 0.5);
    ending.style.opacity = String(over);
    ending.style.transform = `scale(${(0.92 + over * 0.08).toFixed(3)})`;
  };
}

function StoryLines({ story: { label, messages, ending, escrow } }: { story: Story }) {
  return (
    <div className={escrow ? "chat-part safe" : "chat-part"}>
      <p className="side">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={escrow ? "M5 13l5 5L19 7" : "M6 6l12 12M18 6L6 18"} /></svg>
        {escrow ? "With Vaultix" : "Without Vaultix"}
      </p>
      <div className="chat-lines" role="img" aria-label={label}>
        {escrow && (
          <div className="hold">
            <span className="hold-box full"><b>1,000</b><small>Escrow</small></span>
            <span className="hold-line">
              <span className="hold-limit"><small>{escrow.limit}</small><span><i /></span></span>
              <b className="hold-coin">{escrow.pays}</b>
            </span>
            <span className="hold-you"><b>0</b><small>You</small></span>
          </div>
        )}
        {messages.map(([day, text]) => <p key={day} className="said"><small>{day}<b className="ignored">No reply</b></small><span>{text}</span></p>)}
        <div className="chat-end">
          <span className="reply"><i /><i /><i /></span>
          <p className="ending"><strong>{ending[0]}</strong>{ending[1]}</p>
        </div>
      </div>
    </div>
  );
}

/** The same silence twice: first without Vaultix, then with it. */
export function Unanswered({ without, safe }: { without: Story; safe: Story }) {
  const ref = useScene<HTMLDivElement>((root) => {
    const [first, second] = [lengthOf(without), lengthOf(safe)];
    const parts = all(root, ".chat-part");
    const [drawFirst, drawSecond] = [storyDrawer(parts[0]!, without, first), storyDrawer(parts[1]!, safe, second)];
    return (time) => {
      const t = time % (first + second);
      const protectedNow = t >= first;
      root.classList.toggle("protected", protectedNow);
      parts[protectedNow ? 0 : 1]!.style.opacity = "0";
      if (protectedNow) drawSecond(t - first);
      else drawFirst(t);
    };
  });
  return <div className="chat" ref={ref}><StoryLines story={without} /><StoryLines story={safe} /></div>;
}

// ----------------------------------------------------------------- The rules

const RULE_TIME = 5;
/** What the drawing shows for each rule, and when that rule applies. Coins run from the vault, except the first one, which fills it. */
const MOVES: { when: string; clock?: string; note: string; coins: [to: "freelancer" | "client", amount: string][] }[] = [
  { when: "The client makes the deposit", note: "1,000 USDC locked", coins: [["client", "1,000"]] },
  { when: "Nothing is delivered by the deadline", clock: "Deadline", note: "Full refund, no fee", coins: [["client", "1,000"]] },
  { when: "The client stays silent for 48 hours", clock: "48 hours", note: "Paid, minus the 5% fee", coins: [["freelancer", "950"]] },
  { when: "Work is rejected, with no agreement", clock: "Arbiter", note: "Divided between them, no fee", coins: [["freelancer", "600"], ["client", "400"]] },
];
const X = { freelancer: 62, vault: 210, client: 358 };

/** Seconds a card needs to fly off the pile, or back onto it. */
const THROW = 0.6;

/** The page stands still here. Scrolling throws the top card off the pile, and the drawing follows the next one. */
/** Seconds for one slow blink of the arrow that points down. */
const BLINK = 2.6;

/** The card on top follows from how far the page has scrolled through the deck. */
function cardAt(root: HTMLElement, pinned: HTMLElement, count: number) {
  const room = root.offsetHeight - pinned.offsetHeight;
  const top = root.getBoundingClientRect().top;
  return { room, top, index: Math.min(count - 1, Math.max(0, Math.floor((-top / room) * count))) };
}

const Arrow = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

export function Rules({ rules, children }: { rules: string[][]; children: ReactNode }) {
  const ref = useScene<HTMLDivElement>((root) => {
    const pinned = one(root, ".deck-view");
    const cards = all(root, ".card");
    const coins = all(root, ".coin-g");
    const words = all(root, ".coin-g text");
    const [clock, clockText, fill, vault, held, note] = [".clock-g", ".clock-g text", ".clock-fill", ".vault-g", ".held", ".note"].map((s) => one(root, s));
    const [when, bar] = [one(root, ".when strong"), one(root, ".when i")];
    const [previous, next, down] = [one(root, ".previous"), one(root, ".next"), one(root, ".deck-down")];
    const paid = { freelancer: one(root, ".paid-freelancer"), client: one(root, ".paid-client") };
    /** For each card: 0 on the pile, 1 thrown away. */
    const thrown = cards.map(() => 0);
    let current = -1;
    let since = 0;
    return (time, step) => {
      const index = cardAt(root, pinned, rules.length).index;
      if (index !== current) {
        // Someone who arrives from below finds the first cards already gone.
        if (current === -1) thrown.fill(1, 0, index);
        current = index;
        since = time;
        previous.setAttribute("aria-disabled", String(index === 0));
        next.setAttribute("aria-disabled", String(index === rules.length - 1));
      }
      thrown.forEach((value, i) => {
        thrown[i] = i < index ? Math.min(1, value + step / THROW) : Math.max(0, value - step / THROW);
      });
      const away = thrown.map((value) => ease(value, 0, 1));
      const gone = away.reduce((sum, value) => sum + value, 0);
      cards.forEach((card, i) => {
        const out = away[i]!;
        const depth = Math.max(0, i - gone);
        card.style.transform = `translate(${(-115 * out).toFixed(2)}%, calc(var(--peek) * ${depth.toFixed(3)} - ${(out * 60).toFixed(1)}px)) rotate(${(-16 * out).toFixed(2)}deg) scale(${(1 - depth * 0.05).toFixed(4)})`;
        card.style.opacity = String(1 - ease(out, 0.55, 1));
        card.style.setProperty("--shade", `${Math.min(66, depth * 26).toFixed(1)}%`);
      });
      down.style.opacity = (0.65 + 0.35 * Math.cos((time * 2 * Math.PI) / BLINK)).toFixed(3);
      const p = ((time - since) % RULE_TIME) / RULE_TIME;
      when.textContent = MOVES[index]!.when;
      bar.style.transform = `scaleX(${p.toFixed(4)})`;
      const { clock: name, note: text, coins: moves } = MOVES[index]!;
      const go = name ? ease(p, 0.45, 0.72) : ease(p, 0.12, 0.45);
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
  });
  /** Moves the page to the middle of another card, so the buttons and scrolling never disagree. The pinned view stays where it is. */
  const turn = (by: number) => {
    const root = ref.current!;
    const { room, top, index } = cardAt(root, one(root, ".deck-view"), rules.length);
    const target = index + by;
    if (target < 0 || target >= rules.length) return false;
    window.scrollTo({ top: window.scrollY + top + ((target + 0.5) / rules.length) * room, behavior: "instant" });
    return true;
  };
  /** Does what scrolling down does: the next card, and after the last one the part below. */
  const down = () => turn(1) || window.scrollTo({ top: window.scrollY + ref.current!.getBoundingClientRect().bottom });
  return (
    <div className="deck" ref={ref} style={{ "--cards": rules.length } as React.CSSProperties}>
      <div className="deck-view">
        {children}
        <div className="deck-body">
          <div className="deck-pile">
          <ol className="cards">
            {rules.map(([title, text], i) => (
              <li key={title} className="card" style={{ zIndex: rules.length - i }}>
                <span className="card-count">{i + 1} of {rules.length}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <button type="button" className="deck-turn previous" aria-label="Previous rule" aria-disabled="true" onClick={() => turn(-1)}><Arrow d="M15 5l-7 7 7 7" /></button>
          <button type="button" className="deck-turn next" aria-label="Next rule" onClick={() => turn(1)}><Arrow d="M9 5l7 7-7 7" /></button>
          </div>
          <div className="rules-stage" aria-hidden="true">
            <p className="when"><span>This happens when</span><strong>{MOVES[0]!.when}</strong><i /></p>
        <svg viewBox="0 24 420 256">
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
          <text className="note" x="210" y="270" />
        </svg>
          </div>
        </div>
        <button type="button" className="deck-down" aria-label="Scroll down" onClick={down}><Arrow d="M5 9l7 7 7-7" /></button>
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

/** One direction of the market, next to a locked rate that stays where it is. */
function RateCase({ title, direction }: { title: string; direction: 1 | -1 }) {
  const end = LOCKED + direction * 1_000;
  const falls = direction < 0;
  const move = falls ? "Swap at the locked rate" : "Sell at the market";
  const ref = useScene<HTMLElement>((root) => {
    const [line, gap] = [one(root, ".market-line"), one(root, ".gap")];
    const [dot, tag, sold, locked, best, done] = [".dot-now", ".dot-now span", ".sold", ".kept", ".best", ".job-done"].map((s) => one(root, s));
    return (time) => {
      const u = Math.min(1, (time % ROUND) / 5.4);
      const count = Math.max(1, Math.round(u * POINTS));
      const points = Array.from({ length: count + 1 }, (_, i) => {
        const x = (i / count) * u;
        return `${(x * 100).toFixed(2)},${height(market(x, direction)).toFixed(2)}`;
      });
      const now = market(u, direction);
      line.setAttribute("points", points.join(" "));
      gap.setAttribute("points", `0,${height(LOCKED)} ${points.join(" ")} ${(u * 100).toFixed(2)},${height(LOCKED)}`);
      dot!.style.left = `${u * 100}%`;
      dot!.style.top = `${height(now)}%`;
      dot!.classList.toggle("flip", u > 0.5);
      tag!.textContent = `Market Rp${Math.round(now).toLocaleString("en-US")}`;
      sold!.textContent = rupiah(now * AMOUNT);
      locked!.textContent = rupiah(Math.max(now, LOCKED) * AMOUNT);
      // The USDC only arrives when the job is done, so there is nothing to decide before that.
      done!.classList.toggle("reached", u === 1);
      best!.textContent = u === 1 ? move : "Wait until the job is done";
    };
  });
  return (
    <figure className={falls ? "rate-case falls" : "rate-case"} ref={ref}>
      <figcaption>{title}</figcaption>
      <div className="chart-area" role="img" aria-label={`Between the start and the end of the job, the market rate goes from 16,000 to ${end.toLocaleString("en-US")} rupiah. The locked rate stays at 16,000.`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon className={falls ? "gap covered" : "gap"} />
          <line x1="0" x2="100" y1={height(LOCKED)} y2={height(LOCKED)} className="locked-line blue" />
          <line x1="0" x2="100" y1={height(LOCKED)} y2={height(LOCKED)} className="locked-line" />
          <polyline className="market-line" />
        </svg>
        <span className="axis" style={{ top: `${height(LOCKED)}%` }}>Locked at Rp16,000</span>
        <span className={falls ? "dot-now below" : "dot-now"}><span /></span>
      </div>
      <div className="job-line">
        <p><strong>Job starts</strong>Rate locked</p>
        <p className="job-done reached"><strong>Job done</strong>Escrow pays 950 USDC</p>
      </div>
      <dl className="chart-values">
        <div><dt>950 USDC at the market</dt><dd className="sold">{rupiah(end * AMOUNT)}</dd></div>
        <div><dt>With the option</dt><dd className="kept">{rupiah(Math.max(end, LOCKED) * AMOUNT)}</dd></div>
        <div><dt>Best move</dt><dd className="best">{move}</dd></div>
      </dl>
    </figure>
  );
}

export function RateChart() {
  return (
    <div className="chart">
      <div className="chart-pair">
        <RateCase title="The rate falls before the job is done" direction={-1} />
        <RateCase title="The rate rises before the job is done" direction={1} />
      </div>
      <p>Example rates, not live ones. The premium is not deducted.</p>
    </div>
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
  });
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
