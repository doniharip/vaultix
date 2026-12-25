"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { errorText, useWallet } from "./wallet";

/** Runs one action at a time and shows its result or error. */
export function useAction() {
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
      {busy ? "Working…" : message?.text}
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
  const { me, ready } = useWallet();
  if (!ready) return <p>Loading…</p>;
  if (!me) return <p>Sign in with a wallet above to open this page.</p>;
  return children;
}

export function onSubmit(handler: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handler(new FormData(event.currentTarget));
  };
}
