"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { short } from "./format";
import { errorText, useWallet } from "./wallet";

/** Runs one action at a time and shows its result or error. */
export function useAction() {
  const { phase } = useWallet();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  async function run(task: () => Promise<string | void>) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const text = await task();
      if (text) setMessage({ text, bad: false });
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
    } finally {
      setBusy(false);
    }
  }
  const status = (
    <p role="status" className={message?.bad ? "bad" : "good"}>
      {busy ? phase || "Working…" : message?.text}
    </p>
  );
  return { busy, run, status };
}

/** Loads data and refreshes it regularly, because the other side can change an order at any time. */
export function usePoll<T>(load: () => Promise<T>, key: string, ms = 4_000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  // `load` is a new function on every render, so `key` decides when the data has to be replaced.
  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [key]);
  useEffect(() => {
    setData(null);
    void refresh();
    const timer = setInterval(refresh, ms);
    return () => clearInterval(timer);
  }, [refresh, ms]);
  return { data, error, refresh };
}

export function RequireLogin({ children }: { children: ReactNode }) {
  const { me, ready, isLocal } = useWallet();
  if (!ready) return <p>Loading…</p>;
  if (!me) return <p>{isLocal ? "You are signed out. Pick a role above and choose Enter demo to open this page." : "Connect a wallet above to open this page."}</p>;
  return children;
}

/** A transaction or address, linked to the block explorer when the network has one. */
export function ChainLink({ kind, value }: { kind: "tx" | "address"; value: string }) {
  const { explorer } = useWallet();
  if (!explorer) return <code title={value}>{short(value)}</code>;
  return <a className="chain-link" href={`${explorer}/${kind}/${value}`} target="_blank" rel="noreferrer" title={value}><code>{short(value)}</code><span className="sr-only"> on BaseScan</span></a>;
}

export function Copy({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState("");
  return (
    <button type="button" className="cta" onClick={() => navigator.clipboard.writeText(value).then(() => setState("Copied"), () => setState("Select and copy it by hand"))}>
      <span aria-live="polite">{state || label}</span>
    </button>
  );
}

export function onSubmit(handler: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handler(new FormData(event.currentTarget));
  };
}
