"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export const FAUCETS = "https://docs.base.org/get-started/get-funds";

/** First steps for someone new. It disappears once everything needed for a first order is ready. */
export function Start() {
  const { me, ready, isLocal, usesProvider } = useWallet();
  // The demo wallets of the local chain already have everything.
  if (!ready || (isLocal && !usesProvider)) return null;
  return me ? <Steps key={me.wallet} /> : <List connected={false} gas={false} tokens={false} profile={false} />;
}

function Steps() {
  const { me, balance } = useWallet();
  const { data } = usePoll(balance, me!.wallet, 8_000);
  if (!data) return null;
  const state = { gas: data.eth > 0n, tokens: data.usdc > 0n || data.rupiah > 0n, profile: !!me!.name };
  if (state.gas && state.tokens && state.profile) return null;
  return <List connected {...state} />;
}

function List({ connected, gas, tokens, profile }: { connected: boolean; gas: boolean; tokens: boolean; profile: boolean }) {
  const { hasWallet, network, isLocal } = useWallet();
  const steps: [done: boolean, title: string, text: ReactNode][] = [
    [connected, "Connect your wallet", hasWallet
      ? "Choose Connect wallet above. Your wallet is your account, so there is no password."
      : <>Install <a href="https://metamask.io/download" target="_blank" rel="noreferrer">MetaMask</a>, then reload this page. On a phone, open this page in the browser inside the MetaMask app.</>],
    [gas, "Get free test ETH", isLocal
      ? "Every transaction costs a little ETH. On the local chain, send some from a demo wallet."
      : <>Every transaction costs a little ETH. Get it for free from a <a href={FAUCETS} target="_blank" rel="noreferrer">{network} faucet</a>.</>],
    [tokens, "Get test USDC or rupiah", <>Clients pay with USDC. Option sellers lock rupiah. Both are free on the <Link href="/app/account">Account</Link> page.</>],
    [profile, "Save your profile", <>Add your name and a contact on the <Link href="/app/account">Account</Link> page, and choose if you are a freelancer or an option seller.</>],
  ];
  const next = steps.findIndex(([done]) => !done);
  return (
    <section className="start">
      <h2>Start here</h2>
      <ol>
        {steps.map(([done, title, text], i) => (
          <li key={title} className={done ? "done" : i === next ? "next" : undefined}>
            <h3>{title}{done && <small className="good">Done</small>}</h3>
            {!done && <p>{text}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
