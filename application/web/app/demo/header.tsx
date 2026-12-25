"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { short } from "@/lib/format";
import { useAction } from "@/lib/ui";
import { DEMO_WALLETS, useWallet } from "@/lib/wallet";

export function Header() {
  const { me, ready, error, isLocal, login, logout } = useWallet();
  const { busy, run, status } = useAction();
  const [demo, setDemo] = useState(DEMO_WALLETS[0]!.index);
  const path = usePathname();
  const links = [
    ["/demo", "Freelancers", true],
    ["/demo/orders", "Orders", me],
    ["/demo/new", "New order", me?.isFreelancer],
    ["/demo/options", "Options", me && !me.isArbiter],
    ["/demo/arbiter", "Disputes", me?.isArbiter],
    ["/demo/account", "Account", me],
  ] as const;
  return (
    <>
      <header className="demo-nav">
        <Logo />
        <nav aria-label="Demo">
          <ul className="nav-links">
            {links.filter(([, , show]) => show).map(([href, label]) => (
              <li key={href}>
                <Link href={href} aria-current={path === href || (href !== "/demo" && path.startsWith(`${href}/`)) ? "page" : undefined}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <div className="wallet">
        {me ? (
          <>
            <p>Signed in as <strong>{me.name || short(me.wallet)}</strong></p>
            <button className="cta" onClick={() => run(logout)} disabled={busy}>Sign out</button>
          </>
        ) : !ready ? (
          <p>{error ? "Not connected." : "Loading…"}</p>
        ) : (
          <>
            <p>{isLocal ? "Pick a role to try. No wallet needed." : "Connect a wallet to start."}</p>
            {isLocal && (
              <>
                <select aria-label="Demo wallet" value={demo} onChange={(e) => setDemo(Number(e.target.value))}>
                  {DEMO_WALLETS.map((w) => <option key={w.index} value={w.index}>{w.label}</option>)}
                </select>
                <button className="cta solid" onClick={() => run(() => login(demo))} disabled={busy}>Enter demo</button>
              </>
            )}
            <button className="cta" onClick={() => run(() => login())} disabled={busy}>Connect wallet</button>
          </>
        )}
      </div>
      {error && <p className="bad">The backend cannot be reached: {error}</p>}
      {status}
    </>
  );
}
