"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { rupiah, usdc } from "@/lib/format";
import { ROLES, RP, start, USDC, type Actor, type Holder, type Role, type State } from "@/lib/play";
import { ArbiterPlay } from "./arbiter";
import { ClientPlay } from "./client";
import { FreelancerPlay } from "./freelancer";
import type { PlayProps } from "./parts";
import { SellerPlay } from "./seller";

const PLAYS: Record<Role, (props: PlayProps) => React.ReactNode> = {
  freelancer: FreelancerPlay,
  client: ClientPlay,
  "option-seller": SellerPlay,
  arbiter: ArbiterPlay,
};
/** What everyone owns at the start. */
const FIRST: Record<Role, State> = {
  freelancer: start({ usdc: { freelancer: 200n * USDC, client: 10_000n * USDC }, idr: { seller: 300_000_000n * RP } }),
  client: start({ usdc: { client: 2_000n * USDC } }),
  "option-seller": start(),
  arbiter: start(),
};
const HOLDERS: Record<Role, Holder[]> = {
  freelancer: ["freelancer", "client", "escrow", "seller", "lock", "fee"],
  client: ["client", "escrow", "freelancer", "fee"],
  "option-seller": ["seller", "lock", "freelancer", "client", "escrow", "fee"],
  arbiter: ["escrow", "freelancer", "client"],
};
const HOLDER_NAMES: Record<Holder, string> = {
  freelancer: "Freelancer", client: "Client", seller: "Option seller", escrow: "Escrow", lock: "Locked by the option", fee: "Platform fee",
};
const ACTOR_NAMES: Record<Actor, string> = {
  freelancer: "The freelancer", client: "The client", "option-seller": "The option seller", arbiter: "The arbiter", vaultix: "Vaultix",
};
const MINE: Record<Role, Holder | null> = { freelancer: "freelancer", client: "client", "option-seller": "seller", arbiter: null };

export function Stage({ role }: { role: Role }) {
  const [history, setHistory] = useState([FIRST[role]]);
  const s = history.at(-1)!;
  const { name, steps } = ROLES[role];
  const Play = PLAYS[role];
  const task = useRef<HTMLDivElement>(null);
  const seen = useRef(history);

  // Every action replaces the task, so bring the new one into view for the eye and for screen readers.
  useEffect(() => {
    if (seen.current === history) return;
    seen.current = history;
    task.current!.focus({ preventScroll: true });
    if (task.current!.getBoundingClientRect().top < 0) task.current!.scrollIntoView();
  }, [history]);

  const who = (actor: Actor) => (actor === role ? "You" : ACTOR_NAMES[actor]);
  const latest = s.fresh ? s.log.slice(-s.fresh) : [];
  return (
    <>
      <h1>{role === "arbiter" ? "You are the" : "You are"} <strong>{role === "arbiter" ? "arbiter" : role === "option-seller" ? "an option seller" : `a ${name.toLowerCase()}`}</strong></h1>
      <ol className="track" aria-label="Your steps">
        {steps.map((label, i) => (
          <li key={label} className={i < s.step ? "past" : i === s.step ? (i === steps.length - 1 ? "past now" : "now") : ""} aria-current={i === s.step ? "step" : undefined}>{label}</li>
        ))}
      </ol>
      <div className="play-grid">
        <div className="task" ref={task} tabIndex={-1} key={history.length}>
          {latest.length > 0 && (
            <div className="latest">
              <h2>What just happened</h2>
              <ul>
                {latest.map((h, i) => <li key={i} style={{ "--i": i } as React.CSSProperties}><span className="muted">Day {h.day}</span><span><strong>{who(h.by)}</strong> {h.text}.</span></li>)}
              </ul>
            </div>
          )}
          <Play s={s} go={(next) => setHistory([...history, next])} restart={() => setHistory([FIRST[role]])} />
          {history.length > 1 && (
            <div className="buttons again">
              <button className="cta" onClick={() => setHistory(history.slice(0, -1))}>Back one step</button>
              {s.step < steps.length - 1 && <button className="cta" onClick={() => setHistory([FIRST[role]])}>Start over</button>}
            </div>
          )}
        </div>
        <aside>
          <section>
            <h2>Who holds what</h2>
            <Clocks s={s} />
            <table className="money">
              <tbody>
                {HOLDERS[role].map((holder) => (
                  <tr key={holder} className={holder === MINE[role] ? "mine" : undefined}>
                    <th scope="row">{holder === MINE[role] ? "You" : HOLDER_NAMES[holder]}</th>
                    <td><Amounts s={s} holder={holder} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {s.log.length > 0 && (
            <section>
              <h2>History</h2>
              <ol className="log">
                {s.log.map((h, i) => (
                  <li key={i}><span className="muted">Day {h.day}{h.call && <> · <code>{h.call}</code></>}</span><span>{who(h.by)} {h.text}.</span></li>
                ))}
              </ol>
              <p className="muted">Names such as <code>fundOrder</code> are the contract functions that do this on the blockchain.</p>
            </section>
          )}
          <p className="muted"><Link href="/demo">Choose another role</Link></p>
        </aside>
      </div>
    </>
  );
}

function Clocks({ s }: { s: State }) {
  if (!s.order || !s.log.length) return null;
  return (
    <p className="muted">
      Day {s.day} after the deposit. Work is due on day {s.order.days}{s.option ? `, and the option ends on day ${s.option.ends}` : ""}.
    </p>
  );
}

function Amounts({ s, holder }: { s: State; holder: Holder }) {
  const rows = ([["usdc", usdc], ["idr", rupiah]] as const).flatMap(([unit, show]) => {
    const now = s.balances[unit][holder];
    const change = s.before ? now - s.before[unit][holder] : 0n;
    if (!now && !change) return [];
    return [
      <span key={unit}>
        {show(now)}
        {change !== 0n && <small className={change > 0n ? "good" : "bad"}>{change > 0n ? "+" : "−"}{show(change > 0n ? change : -change)}</small>}
      </span>,
    ];
  });
  return rows.length ? rows : <span className="none">Nothing</span>;
}
