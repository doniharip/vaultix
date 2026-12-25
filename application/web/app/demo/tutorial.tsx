"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useWallet } from "@/lib/wallet";

const STORAGE = "vaultix-tutorial";
/** From this width the page makes room for the panel. Keep it equal to the media query in demo.css. */
const WIDE = "(min-width: 1360px)";

const STEPS: { role: string; text: ReactNode }[] = [
  { role: "Demo Client", text: <>Open <Link href="/demo/account">Account</Link> and copy the wallet address.</> },
  { role: "Demo Freelancer A", text: <>Open <Link href="/demo/new">New order</Link>, paste that address, fill in the job and create the order.</> },
  { role: "Demo Client", text: <>Open the order from <Link href="/demo/orders">Orders</Link>, then accept and deposit.</> },
  { role: "Demo Freelancer A", text: <>Open the order and request an option under Rate protection. You can skip this and step 5.</> },
  { role: "Demo Option Seller", text: <>Open <Link href="/demo/options">Options</Link> and accept the request.</> },
  { role: "Demo Freelancer A", text: <>Open the order and deliver the work.</> },
  { role: "Demo Client", text: <>Open the order and accept the work, or reject it to start a dispute.</> },
  { role: "Demo Client", text: <>Open <Link href="/demo/options">Options</Link> and set the market rate to 15000.</> },
  { role: "Demo Freelancer A", text: <>Open the order, compare both amounts and swap at your locked rate.</> },
];

interface Saved {
  open: boolean;
  done: number[];
}

function load(): Saved {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE) ?? "") as Saved;
    if (typeof saved.open === "boolean" && Array.isArray(saved.done)) return saved;
  } catch {
    // Nothing saved yet.
  }
  return { open: matchMedia(WIDE).matches, done: [] };
}

/** The steps use the demo roles, which only exist on the local chain. */
export function Tutorial() {
  const { isLocal } = useWallet();
  return isLocal ? <Panel /> : null;
}

/** Stays on screen on every demo page, so the steps can be followed while trying them. */
function Panel() {
  const [{ open, done }, setState] = useState(load);
  const next = STEPS.findIndex((_, i) => !done.includes(i));

  useEffect(() => sessionStorage.setItem(STORAGE, JSON.stringify({ open, done })), [open, done]);

  const toggle = (i: number) =>
    setState({ open, done: done.includes(i) ? done.filter((x) => x !== i) : [...done, i] });

  return (
    <aside className={open ? "tutorial open" : "tutorial"} aria-label="Tutorial">
      <div className="tutorial-head">
        <h2>Tutorial <small>{done.length} of {STEPS.length}</small></h2>
        <button className="cta" aria-expanded={open} aria-controls="tutorial-steps" onClick={() => setState({ open: !open, done })}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d={open ? "M3 12h10" : "M3 3h10v10H3z"} /></svg>
          {open ? "Minimize" : "Maximize"}
        </button>
      </div>
      <div className="tutorial-body" id="tutorial-steps" hidden={!open}>
        <p className="muted">To change roles, choose Sign out, pick the next role and choose Enter demo.</p>
        <ol>
          {STEPS.map(({ role, text }, i) => (
            <li key={i} className={done.includes(i) ? "done" : i === next ? "next" : undefined}>
              <input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} aria-label={`Step ${i + 1} done`} />
              <div><strong>{i + 1}. {role}</strong><p>{text}</p></div>
            </li>
          ))}
        </ol>
        <p className="muted">For a dispute, reject the work in step 7. Then enter as Arbiter and decide it under Disputes.</p>
        {done.length > 0 && <button className="cta" onClick={() => setState({ open, done: [] })}>Start over</button>}
      </div>
    </aside>
  );
}
