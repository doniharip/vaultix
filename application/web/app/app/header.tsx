"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";
import { rate, short } from "@/lib/format";
import { useAction } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";
import { NetworkSwitch, WrongNetwork } from "./network";

export function Header() {
  const { config, me, ready, error, hasWallet, login, logout } = useWallet();
  const { busy, run, status } = useAction();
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
        <Link href="/demo" className="cta">Try the Demo</Link>
      </header>
      <div className="wallet">
        <NetworkSwitch />
        {config?.rate && <p className="rate-now" title="Daily rate of the European Central Bank">1 USDC ≈ {rate(config.rate)}<small>Daily market rate</small></p>}
        {me ? (
          <>
            <p>Signed in as <strong>{me.name || short(me.wallet)}</strong></p>
            <button className="cta" onClick={() => run(logout)} disabled={busy}>Sign out</button>
          </>
        ) : !ready ? (
          <p>{error ? "Not connected." : "Loading…"}</p>
        ) : (
          <>
            <p>{hasWallet ? "Connect your wallet to start." : "You need a wallet such as MetaMask."}</p>
            {hasWallet
              ? <button className="cta solid" onClick={() => run(login)} disabled={busy}>Connect wallet</button>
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
