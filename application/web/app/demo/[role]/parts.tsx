"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { parseRate, rate, rupiah, toRupiah, usdc } from "@/lib/format";
import type { State } from "@/lib/play";

export interface PlayProps {
  s: State;
  go: (next: State) => void;
  restart: () => void;
}

/** A form that shows why an answer was refused instead of moving on. */
export function Form({ onData, children, wide }: { onData: (data: FormData) => void; children: ReactNode; wide?: boolean }) {
  const [error, setError] = useState("");
  return (
    <form className={wide ? "wide" : undefined} onSubmit={(event) => {
      event.preventDefault();
      try {
        onData(new FormData(event.currentTarget));
      } catch (e) {
        setError((e as Error).message);
      }
    }}>
      {children}
      {error && <p className="bad full" role="alert">{error}</p>}
    </form>
  );
}

export function AddressField({ label, sample }: { label: string; sample: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="full address">
      <label>{label}<input ref={input} name="address" required pattern="\s*0x[0-9a-fA-F]{40}\s*" title="0x followed by 40 letters and numbers" placeholder="0x…" autoComplete="off" spellCheck={false} /></label>
      <button type="button" className="cta" onClick={() => { input.current!.value = sample; }}>Use a sample address</button>
    </div>
  );
}

const PRESETS = [15_000, 16_000, 18_000];

/** Moves the market, so both outcomes of an option can be tried. */
export function RateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <fieldset className="rates-field">
      <legend>Market rate now (rupiah per USDC)</legend>
      <div className="buttons">
        {PRESETS.map((n) => <button type="button" key={n} className="cta" aria-pressed={value === String(n)} onClick={() => onChange(String(n))}>{rate(n)}</button>)}
      </div>
      <label>Or try another rate<input value={value} onChange={(e) => onChange(e.target.value)} inputMode="numeric" /></label>
    </fieldset>
  );
}

/** The rate being typed, or null while it is not a usable number. */
export function readRate(value: string) {
  try {
    const n = parseRate(value);
    return n >= 1_000n && n <= 100_000n ? n : null;
  } catch {
    return null;
  }
}

export function Compare({ amount, strike, market }: { amount: bigint; strike: bigint; market: bigint }) {
  const best = market < strike ? "option" : market > strike ? "market" : "";
  return (
    <>
      <div className="compare">
        <p className={best === "option" ? "best" : undefined}><small>With your option</small>{rupiah(toRupiah(amount, strike))}{best === "option" && <em>Pays more</em>}</p>
        <p className={best === "market" ? "best" : undefined}><small>At the market</small>{rupiah(toRupiah(amount, market))}{best === "market" && <em>Pays more</em>}</p>
      </div>
      <p>
        {best === "option" && `The dollar fell to ${rate(String(market))}. Your ${usdc(amount)} is worth less in rupiah now, but your option still pays ${rate(String(strike))}.`}
        {best === "market" && `The dollar rose to ${rate(String(market))}, so the market pays more than your option. Keep your USDC and let the option end.`}
        {best === "" && "Both pay the same right now."}
      </p>
    </>
  );
}

export function Done({ title, children, restart }: { title: string; children: ReactNode; restart: () => void }) {
  return (
    <section className="done">
      <h2>{title}</h2>
      {children}
      <div className="buttons">
        <button className="cta solid" onClick={restart}>Try again</button>
        <Link className="cta" href="/demo">Choose another role</Link>
      </div>
    </section>
  );
}
