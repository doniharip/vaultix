"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { short } from "@/lib/format";
import { useAction } from "@/lib/ui";
import { DEMO_WALLETS, useWallet } from "@/lib/wallet";
import { NetworkSwitch, WrongNetwork } from "./network";

export function Header() {
  const { me, ready, error, isLocal, hasWallet, login, logout } = useWallet();
  const { busy, run, status } = useAction();
  const [demo, setDemo] = useState(DEMO_WALLETS[0]!.index);
  const path = usePathname();
  const links = [
    ["/app", "Freelancers", true],
    ["/app/orders", "Orders", me],
    ["/app/new", "New order", me?.isFreelancer],
    ["/app/options", "Options", me && !me.isArbiter],
    ["/app/arbiter", "Disputes", me?.isArbiter],
    ["/app/account", "Account", me],
  ] as const;
  return (
    <>
      <header className="demo-nav">
        <Logo />
        <nav aria-label="App">
          <ul className="nav-links">
            {links.filter(([, , show]) => show).map(([href, label]) => (
              <li key={href}>
                <Link href={href} aria-current={path === href || (href !== "/app" && path.startsWith(`${href}/`)) ? "page" : undefined}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <div className="wallet">
        <NetworkSwitch />
        {me ? (
          <>
            <p>Signed in as <strong>{me.name || short(me.wallet)}</strong></p>
            <button className="cta" onClick={() => run(logout)} disabled={busy}>Sign out</button>
          </>
        ) : !ready ? (
          <p>{error ? "Not connected." : "Loading…"}</p>
        ) : (
          <>
            <p>{isLocal ? "Pick a role to try. No wallet needed." : hasWallet ? "Connect your wallet to start." : "You need a wallet such as MetaMask."}</p>
            {isLocal && (
              <>
                <select aria-label="Demo wallet" value={demo} onChange={(e) => setDemo(Number(e.target.value))}>
                  {DEMO_WALLETS.map((w) => <option key={w.index} value={w.index}>{w.label}</option>)}
                </select>
                <button className="cta solid" onClick={() => run(() => login(demo))} disabled={busy}>Enter demo</button>
              </>
            )}
            {hasWallet || isLocal
              ? <button className={isLocal ? "cta" : "cta solid"} onClick={() => run(() => login())} disabled={busy}>Connect wallet</button>
              : <a className="cta solid" href="https://metamask.io/download" target="_blank" rel="noreferrer">Get MetaMask</a>}
          </>
        )}
      </div>
      {error && <p className="bad">The backend cannot be reached: {error}</p>}
      <WrongNetwork />
      {status}
    </>
  );
}
