"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

type Place = "freelancer" | "client" | "vault" | "fee" | "seller" | "lock";
type Unit = "usdc" | "idr";
/** What someone answers in a step. The mark decides the icon and the colour. */
type Mark = "agree" | "extend" | "dispute" | "decline";
type Answer = [mark: Mark, label: string];
interface Step {
  /** Days since the client paid. The time bars are drawn from it. */
  day: number;
  title: string;
  text: string;
  /** Contract function behind this step, or null when it happens off-chain. */
  call: string | null;
  moves?: [from: Place, to: Place, amount: number, unit?: Unit][];
  /** Answers shown above each side. They come first, the money moves after them. */
  says?: Partial<Record<"freelancer" | "client" | "vault" | "seller", Answer>>;
  /** How much of the job is done, shown as the ring around the freelancer. */
  work?: number;
  /** Market rate in rupiah per USDC during this step. */
  rate?: number;
  disputed?: boolean;
}

/** Rupiah amounts are in millions. The freelancer starts with 20 USDC for the premium. */
const START: Record<Unit, Record<Place, number>> = {
  usdc: { freelancer: 20, client: 1000, vault: 0, fee: 0, seller: 0, lock: 0 },
  idr: { freelancer: 0, client: 0, vault: 0, fee: 0, seller: 15.2, lock: 0 },
};
const SPOT: Record<Place, [x: string, y: string]> = {
  freelancer: ["12%", "33%"],
  client: ["88%", "33%"],
  vault: ["50%", "33%"],
  seller: ["12%", "80%"],
  lock: ["50%", "80%"],
  fee: ["88%", "80%"],
};
/** Days after the deposit. The contract keeps the last 3 days of an option free for review and swapping. */
const DEADLINE = 14;
const EXTENDED = 17;
const OPTION_END = 20;
const STEP_MS = 4_600;
const TRAVEL_MS = 1_050;
/** Coins that turn a corner need the time of two straight trips. */
const CORNER_MS = 2 * TRAVEL_MS;
const ANSWER_MS = 1_000;

const ICONS: Record<Mark, string> = {
  agree: "M5 12.5l4.5 4.5L19 7.5",
  extend: "M12 6.5V12l4 2.5M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0",
  dispute: "M12 5v9M12 18.4v.2",
  decline: "M7 7l10 10M17 7L7 17",
};

const OPENING: Step[] = [
  { day: 0, title: "They agree on the job", text: "Freelancer and client settle the work, price and deadline in chat. Here it is 1,000 USDC for 14 days of work.", call: null, says: { freelancer: ["agree", "Agreed"], client: ["agree", "Agreed"] } },
  { day: 0, title: "The client locks the payment", text: "The client checks the terms and deposits 1,000 USDC. The deadline starts counting now.", call: "fundOrder", says: { client: ["agree", "Accepted"] }, moves: [["client", "vault", 1000]] },
  { day: 1, title: "The freelancer locks a rate", text: "The freelancer pays a 20 USDC premium. A seller locks Rp15.2 million, enough to swap 950 USDC at Rp16,000 until day 20.", call: "acceptOption", says: { seller: ["agree", "Accepted"] }, moves: [["freelancer", "seller", 20], ["seller", "lock", 15.2, "idr"]] },
];

const WORK: Step = { day: 7, title: "The freelancer works", text: "The payment is already locked, so the freelancer can focus on the job. Both clocks keep running.", call: null, work: 60 };
const DELIVER: Step = { day: 12, title: "The freelancer delivers", text: "The files are handed over. The client has 48 hours to check them.", call: "submitWork", work: 100, says: { freelancer: ["agree", "Delivered"] } };
const PAY: Step = { day: 13, title: "The client accepts the work", text: "The freelancer receives 950 USDC after the 5% fee, and the client leaves a rating on-chain.", call: "confirmCompletion", work: 100, says: { client: ["agree", "Accepted"] }, moves: [["vault", "freelancer", 950], ["vault", "fee", 50]] };

const SCENARIOS: { name: string; steps: Step[] }[] = [
  {
    name: "Rate falls",
    steps: [
      ...OPENING,
      WORK,
      DELIVER,
      { ...PAY, rate: 15_000 },
      { day: 15, title: "The freelancer swaps at the locked rate", text: "The market now pays Rp14.25 million for 950 USDC. The option still pays Rp15.2 million, so the freelancer uses it.", call: "exercise", work: 100, rate: 15_000, says: { freelancer: ["agree", "Swap"] }, moves: [["freelancer", "seller", 950], ["lock", "freelancer", 15.2, "idr"]] },
    ],
  },
  {
    name: "Rate rises",
    steps: [
      ...OPENING,
      WORK,
      DELIVER,
      { ...PAY, rate: 17_000 },
      { day: 20, title: "The freelancer lets the option end", text: "The market pays Rp16.15 million, more than the locked rate. The seller takes the rupiah back and keeps the premium.", call: "release", work: 100, rate: 17_000, says: { freelancer: ["decline", "Not needed"] }, moves: [["lock", "seller", 15.2, "idr"]] },
    ],
  },
  {
    name: "More time",
    steps: [
      ...OPENING,
      { ...WORK, work: 40 },
      { day: 13, title: "The freelancer asks for more time", text: "The option runs to day 20, so the deadline can move from day 14 to day 17 at most. The last 3 days are for review and swapping.", call: "requestExtension", work: 70, says: { freelancer: ["extend", "3 more days?"] } },
      { day: 13, title: "The client agrees", text: "Only the client can move the deadline. The payment stays locked and the rate is still covered.", call: "extendDeadline", work: 70, says: { client: ["extend", "Extended"] } },
      { ...DELIVER, day: 16 },
      { ...PAY, day: 17 },
    ],
  },
  {
    name: "Refund",
    steps: [
      ...OPENING,
      { ...WORK, work: 40 },
      { day: 15, title: "The deadline passes", text: "Nothing was delivered in time, and the freelancer can no longer hand in the work.", call: null, work: 40 },
      { day: 15, title: "The client takes everything back", text: "All 1,000 USDC returns to the client, without a fee or an arbiter.", call: "claimRefund", work: 40, says: { client: ["decline", "Refund"] }, moves: [["vault", "client", 1000]] },
      { day: 15, title: "The option ends too", text: "There is no USDC to swap, so the rupiah goes back to the seller. The premium stays with them.", call: "release", work: 40, moves: [["lock", "seller", 15.2, "idr"]] },
    ],
  },
  {
    name: "Dispute",
    steps: [
      ...OPENING,
      WORK,
      DELIVER,
      { day: 13, title: "The client rejects the work", text: "The payment stays locked while both sides add evidence and try to agree.", call: "rejectWork", work: 100, disputed: true, says: { client: ["dispute", "Rejected"] } },
      { day: 14, title: "They try to agree on a split", text: "The freelancer proposes a split, and accepting it would close the order at once. Here the client turns it down.", call: "proposeSettlement", work: 100, disputed: true, says: { freelancer: ["agree", "Proposed"], client: ["decline", "Declined"] } },
      { day: 15, title: "The arbiter splits the payment", text: "The arbiter awards 600 USDC to the freelancer and returns 400 to the client. No fee is taken.", call: "resolveDispute", work: 100, says: { vault: ["agree", "Arbiter decided"] }, moves: [["vault", "freelancer", 600], ["vault", "client", 400]] },
      { day: 15, title: "The option shrinks to match", text: "Only the 600 USDC that was paid can be swapped, so Rp5.6 million goes back to the seller early.", call: "releaseExcess", work: 100, moves: [["lock", "seller", 5.6, "idr"]] },
    ],
  },
];

/** The rupiah has no line of its own to the freelancer, so it follows the lines past the option seller. */
const corner = (from: Place, to: Place): Place | null => (from === "lock" && to === "freelancer" ? "seller" : null);
const travelTime = (s: Step) => (s.moves?.some(([from, to]) => corner(from, to)) ? CORNER_MS : TRAVEL_MS);

/** A step first shows the answers, then moves the money, then rests. */
type Phase = "answer" | "move" | "rest";
const firstPhase = (s: Step): Phase => (!s.moves ? "rest" : s.says ? "answer" : "move");

/** Money leaves when the coin does, and only counts at the other end after it has arrived. */
function balances(steps: Step[], step: number, phase: Phase) {
  const total = { usdc: { ...START.usdc }, idr: { ...START.idr } };
  steps.slice(0, step + 1).forEach((s, i) => {
    for (const [from, to, amount, unit = "usdc"] of s.moves ?? []) {
      if (i < step || phase !== "answer") total[unit][from] -= amount;
      if (i < step || phase === "rest") total[unit][to] += amount;
    }
  });
  return total;
}
/** What each person earned or paid so far, with every deduction spelled out. Counts money that has arrived. */
function ledger(steps: Step[], step: number, phase: Phase) {
  const sum = (from: Place, to: Place, unit: Unit = "usdc") =>
    steps.slice(0, phase === "rest" ? step + 1 : step).flatMap((s) => s.moves ?? [])
      .reduce((total, [a, b, amount, u = "usdc"]) => (a === from && b === to && u === unit ? total + amount : total), 0);
  const fee = sum("vault", "fee");
  const paid = sum("vault", "freelancer");
  const deposit = sum("client", "vault");
  const back = sum("vault", "client");
  const swapped = sum("lock", "freelancer", "idr");
  // The premium and a swap both go from the freelancer to the seller. Only a swap also sends rupiah back.
  const premium = sum("freelancer", "seller") - (swapped ? paid : 0);
  const market = steps[step]!.rate ?? 16_000;

  const lines: Record<"freelancer" | "client" | "seller" | "fee", string[]> = { freelancer: [], client: [], seller: [], fee: [] };
  if (paid) lines.freelancer.push(fee ? `${dollars(paid + fee)} − ${fee} fee` : `${dollars(paid)}, no fee`);
  if (premium) {
    lines.freelancer.push(`− ${premium} premium`);
    lines.seller.push(`+ ${premium} premium`);
  }
  if (swapped) {
    lines.freelancer.push(`Swapped to ${millions(swapped)}`);
    lines.seller.push(`− ${millions(swapped - (paid * market) / 1e6)} on swap`);
  } else if (paid) lines.freelancer.push(`Net + ${dollars(paid - premium)} USDC`);
  if (deposit) lines.client.push(`Paid ${dollars(deposit)}`);
  if (back) lines.client.push(`Got back ${dollars(back)}`);
  if (fee) lines.fee.push(`5% of ${dollars(paid + fee)}`);
  return lines;
}
const Lines = ({ of }: { of: string[] }) => of.map((line) => <small key={line} className="entry">{line}</small>);

interface Timer {
  label: string;
  note: string;
  /** Length of the bar in days, and how much of it has passed. */
  end: number;
  passed: number;
  state: "waiting" | "running" | "stopped";
}
const left = (days: number) => (days === 1 ? "1 day left" : `${days} days left`);

/** Both clocks follow from the contract calls made so far, so they cannot disagree with the story. */
function clocks(steps: Step[], step: number) {
  const { day } = steps[step]!;
  const dayOf = (call: string) => steps.slice(0, step + 1).find((s) => s.call === call)?.day;
  const delivered = dayOf("submitWork");
  const used = dayOf("exercise");
  const released = dayOf("release");
  const end = dayOf("extendDeadline") === undefined ? DEADLINE : EXTENDED;
  const funded = dayOf("fundOrder") !== undefined;
  const working = funded && delivered === undefined && day <= end;

  const work: Timer = { label: "Work deadline", end, passed: Math.min(delivered ?? day, end), state: "stopped", note: "Deadline missed" };
  if (!funded) Object.assign(work, { state: "waiting", note: "Starts at the deposit" });
  else if (working) Object.assign(work, { state: "running", note: left(end - day) });
  else if (delivered !== undefined) work.note = `Delivered on day ${delivered}`;

  const option: Timer = { label: "Rate option", end: OPTION_END, passed: used ?? released ?? day, state: "running", note: left(OPTION_END - day) };
  if (dayOf("acceptOption") === undefined) Object.assign(option, { state: "waiting", note: "Not bought yet" });
  else if (used !== undefined) Object.assign(option, { state: "stopped", note: `Used on day ${used}` });
  else if (released !== undefined) Object.assign(option, { state: "stopped", note: `Ended on day ${released}` });
  return { funded, working, delivered: delivered !== undefined, work, option };
}
const dollars = (n: number) => n.toLocaleString("en-US");
/** Sums of decimals such as 15.2 - 5.6 need rounding before they are shown. */
const millions = (n: number) => (n < 0.01 ? "Rp0" : `Rp${Number(n.toFixed(2))}M`);

function Says({ answer, late, onChain }: { answer?: Answer; late?: boolean; onChain?: boolean }) {
  if (!answer) return null;
  const [mark, label] = answer;
  return (
    <span className={`says ${mark}${late ? " late" : ""}`}>
      <i className="ripple" />
      {onChain && <i className="signal" />}
      <span className="bubble">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[mark]} pathLength={1} /></svg>
        {label}
      </span>
    </span>
  );
}

/** Sits above the box it belongs to: the deadline over the escrow, the term over the locked rupiah. */
function Clock({ label, note, end, passed, state }: Timer) {
  return (
    <span className={`clock ${state}`}>
      <span>{label}</span>
      <strong>{note}</strong>
      <span className="term"><i style={{ width: `${state === "waiting" ? 0 : (passed / end) * 100}%` }} /></span>
    </span>
  );
}

const Amount = ({ value }: { value: string }) => <b><span className="pop" key={value}>{value}</span></b>;

export function Simulation() {
  const stage = useRef<HTMLDivElement>(null);
  const [scenario, setScenario] = useState(0);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>("rest");
  const [playing, setPlaying] = useState(false);
  /** Pressing a control asks for motion, so the animation then runs even with reduced motion turned on. */
  const [asked, setAsked] = useState(false);
  const { steps } = SCENARIOS[scenario]!;
  const now = steps[step]!;
  const ended = step === steps.length - 1;
  const { usdc: money, idr } = balances(steps, step, phase);
  const time = clocks(steps, step);
  const income = ledger(steps, step, phase);
  const paidOut = income.freelancer.length > 1;
  const market = now.rate ?? 16_000;
  const beat = `${scenario}-${step}`;
  const both = Boolean(now.says?.freelancer && now.says.client);

  function goTo(nextScenario: number, nextStep: number, play: boolean) {
    setAsked(true);
    setScenario(nextScenario);
    setStep(nextStep);
    setPhase(firstPhase(SCENARIOS[nextScenario]!.steps[nextStep]!));
    setPlaying(play);
  }

  // Start by itself the first time it scrolls into view, unless the visitor prefers less motion.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry!.isIntersecting) return;
      observer.disconnect();
      setPlaying(true);
    }, { threshold: 0.6 });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (phase === "rest") return;
    const timer = setTimeout(() => setPhase(phase === "answer" ? "move" : "rest"), phase === "answer" ? ANSWER_MS : travelTime(now));
    return () => clearTimeout(timer);
  }, [phase, scenario, step, now]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => (ended ? setPlaying(false) : goTo(scenario, step + 1, true)), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, scenario, step, ended]);

  return (
    <div className={asked ? "sim asked" : "sim"} style={{ "--step": `${STEP_MS}ms` } as CSSProperties}>
      <div className="sim-tabs" role="group" aria-label="Outcome to watch">
        {SCENARIOS.map(({ name }, i) => (
          <button key={name} aria-pressed={i === scenario} onClick={() => goTo(i, 0, true)}>{name}</button>
        ))}
      </div>

      <div className="stage" ref={stage} role="img" aria-label={`Freelancer holds ${money.freelancer} USDC and ${millions(idr.freelancer)}, client holds ${money.client} USDC, ${money.vault} USDC is locked in escrow. Option seller holds ${money.seller} USDC and ${millions(idr.seller)}, with ${millions(idr.lock)} locked for the option. Day ${now.day}. ${time.work.label}: ${time.work.note}. ${time.option.label}: ${time.option.note}. Freelancer: ${income.freelancer.join(", ") || "nothing yet"}.`}>
        <div className="wire across" />
        <div className="wire below" />
        <div className="wire upright" />
        <div className={`node person freelancer${time.working ? " working" : ""}`} style={{ left: SPOT.freelancer[0] }}>
          <Says key={beat} answer={now.says?.freelancer} onChain={Boolean(now.call)} />
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="49" />
            <circle className="progress" cx="50" cy="50" r="48.5" pathLength={100} strokeDashoffset={100 - (now.work ?? 0)} opacity={now.work ? 1 : 0} />
            {time.working && <circle className="orbit" cx="50" cy="50" r="44" pathLength={100} />}
          </svg>
          <div><Amount value={dollars(money.freelancer)} /><br /><small>USDC</small>{idr.freelancer > 0 && <strong className="idr">+ {millions(idr.freelancer)}</strong>}</div>
          <span className="name">Freelancer{time.funded && !paidOut && (
            <small>{time.working ? <>Working<i className="typing" aria-hidden="true"><i /><i /><i /></i></> : time.delivered ? "Work delivered" : `Stopped at ${now.work}%`}</small>
          )}<Lines of={income.freelancer} /></span>
        </div>
        <div className="node person client" style={{ left: SPOT.client[0] }}>
          <Says key={beat} answer={now.says?.client} late={both} onChain={Boolean(now.call) && !both} />
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" /></svg>
          <div><Amount value={dollars(money.client)} /><br /><small>USDC</small></div>
          <span className="name">Client<Lines of={income.client} /></span>
        </div>
        <div className={`node vault${money.vault ? " locked" : ""}${now.disputed ? " disputed" : ""}`}>
          <Clock {...time.work} />
          <Says key={beat} answer={now.says?.vault} />
          <div><Amount value={dollars(money.vault)} /><br /><small>{money.vault ? "USDC locked" : "USDC"}</small></div>
        </div>
        <div className="node small seller">
          <Says key={beat} answer={now.says?.seller} />
          <div><Amount value={millions(idr.seller)} /><small>+ {dollars(money.seller)} USDC</small></div>
          <span className="name">Option seller<Lines of={income.seller} /></span>
        </div>
        <div className={`node small lock${idr.lock > 0.01 ? " locked" : ""}`}><Clock {...time.option} /><Amount value={millions(idr.lock)} /><span className="name">Locked rupiah</span></div>
        <div className="node small fee"><Amount value={dollars(money.fee)} /><span className="name">Platform fee<Lines of={income.fee} /></span></div>
        {phase === "move" && now.moves?.map(([from, to, amount, unit]) => {
          const via = corner(from, to);
          const [x0, y0] = SPOT[from], [x1, y1] = SPOT[to], [xv, yv] = SPOT[via ?? to];
          return (
            <span
              key={`${scenario}-${step}-${from}-${to}`}
              className={via ? "coin turning" : "coin"}
              style={{ "--x0": x0, "--y0": y0, "--xv": xv, "--yv": yv, "--x1": x1, "--y1": y1 } as CSSProperties}
            >
              {to === "fee" ? `− ${amount} fee` : unit === "idr" ? millions(amount) : `${dollars(amount)} USDC`}
            </span>
          );
        })}
      </div>

      <p className="market">Day <strong className="pop" key={`${scenario}-${now.day}`}>{now.day}</strong> · Market rate <strong className="pop" key={`${scenario}-${market}`}>Rp{market.toLocaleString("en-US")}</strong> per USDC</p>
      <ol className="steps" aria-label="Steps" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>
        {steps.map((s, i) => (
          <li key={s.title} className={i < step ? "past" : i === step ? (playing ? "now playing" : "now") : ""}>
            <button onClick={() => goTo(scenario, i, false)} aria-label={`Step ${i + 1}: ${s.title}`} aria-current={i === step ? "step" : undefined}>
              <span><i key={`${scenario}-${step}-${playing}`} /></span>
            </button>
          </li>
        ))}
      </ol>
      <div className="story">
        <div className="story-text" aria-live={playing ? "off" : "polite"}>
          <h3 key={`${beat}-title`}>{now.title}</h3>
          <p key={`${beat}-text`}>{now.text}</p>
          <p key={`${beat}-call`} className="call">{now.call ? <>Contract call: <code>{now.call}()</code></> : "Nothing is sent to the blockchain in this step."}</p>
        </div>
        <div className="controls">
          <button className="cta" disabled={step === 0} onClick={() => goTo(scenario, step - 1, playing)} aria-label="Undo, go back one step">Undo</button>
          <button className="cta" onClick={() => (playing ? setPlaying(false) : goTo(scenario, ended ? 0 : step + (step ? 0 : 1), true))}>
            {playing ? "Pause" : ended ? "Watch again" : "Play"}
          </button>
          <button className="cta" disabled={ended} onClick={() => goTo(scenario, step + 1, playing)} aria-label="Skip to the next step">Skip</button>
        </div>
      </div>
    </div>
  );
}
