"use client";

import { useState } from "react";
import type { Option, OrderDetail } from "@/lib/api";
import { OPTION_TEXT, parseRate, parseUsdc, rate, rupiah, span, time, toRupiah, usdc } from "@/lib/format";
import { onSubmit, useAction } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";
import { useRate } from "../../rate";

const DAY = 86_400;
/** 2 days of review plus 1 day to swap. The contract enforces it. */
const MIN_DAYS = 3;
/** Review, negotiation, the arbiter's 7 days, and 1 day to swap. */
const DISPUTE_DAYS = 12;
const CLOSED = ["Completed", "Refunded", "Settled", "Resolved"];

const min = (a: bigint, b: bigint) => (a < b ? a : b);

export function OptionPanel({ o, now, refresh }: { o: OrderDetail; now: number; refresh: () => Promise<void> }) {
  const { me } = useWallet();
  const market = useRate();
  const { busy, run, status } = useAction();
  const isFreelancer = me!.wallet === o.freelancer;
  const canAsk = isFreelancer && !o.option && o.status === "Active" && now <= o.deadline;
  if (!o.option && !canAsk) return null;

  const act = (task: () => Promise<unknown>, done: string) =>
    run(async () => {
      await task();
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      await refresh();
      return done;
    });
  return (
    <section>
      <h2>Rate protection</h2>
      {status}
      <fieldset disabled={busy}>
        {o.option
          ? <Details o={o} option={o.option} market={market.data?.rate} now={now} isFreelancer={isFreelancer} act={act} />
          : market.data && <Request o={o} market={market.data.rate} now={now} act={act} />}
      </fieldset>
    </section>
  );
}

type Act = (task: () => Promise<unknown>, done: string) => Promise<void>;

function Request({ o, market, now, act }: { o: OrderDetail; market: number; now: number; act: Act }) {
  const { approve, sendOption } = useWallet();
  const net = BigInt(o.price) - (BigInt(o.price) * BigInt(o.feeBps)) / 10_000n;
  const maxDays = Math.floor((now + 120 * DAY - o.deadline) / DAY);
  const [strike, setStrike] = useState(String(market));
  const [choice, setChoice] = useState("safe");
  const [custom, setCustom] = useState("7");
  const days = choice === "min" ? MIN_DAYS : choice === "safe" ? 14 : Number(custom);
  const valid = /^\d+$/.test(strike.replaceAll(",", ""));

  const submit = (form: FormData) =>
    act(async () => {
      const premium = parseUsdc(String(form.get("premium")));
      await approve("token", "options", premium);
      await sendOption("requestOption", BigInt(o.id), parseRate(strike), premium, BigInt(o.deadline + days * DAY));
    }, "Request sent. An option seller can accept it now.");

  return (
    <form onSubmit={onSubmit(submit)}>
      <p className="muted">Lock a rate for the {usdc(net)} you will receive. If the rupiah rate falls, you can still swap at your rate. If it rises, you sell at the market instead.</p>
      <label>Rate to lock (rupiah per USDC)<input value={strike} onChange={(e) => setStrike(e.target.value)} inputMode="numeric" required /></label>
      <label>
        Premium you offer (USDC)
        <input name="premium" inputMode="decimal" required defaultValue={(Number(net) / 1e6 * 0.02).toFixed(2)} />
        <span className="muted">Held until a seller accepts. After that it is not returned, even if the order is refunded.</span>
      </label>
      <div className="choices" role="radiogroup" aria-label="How long the option lasts">
        {[["min", `Minimum: ${MIN_DAYS} days after the deadline`], ["safe", "Safer: 14 days after the deadline"], ["custom", "Choose the days yourself"]].map(([value, label]) => (
          <label className="row" key={value}><input type="radio" name="term" checked={choice === value} onChange={() => setChoice(value!)} />{label}</label>
        ))}
        {choice === "custom" && (
          <label>Days after the deadline<input type="number" min={MIN_DAYS} max={maxDays} value={custom} onChange={(e) => setCustom(e.target.value)} required /></label>
        )}
      </div>
      {days >= MIN_DAYS && (
        <p className="muted">
          Ends {time(o.deadline + days * DAY)}. {days === MIN_DAYS ? "The deadline cannot be extended." : `The deadline can still move by up to ${span((days - MIN_DAYS) * DAY)}.`}
          {valid && ` The seller locks ${rupiah(toRupiah(net, strike.replaceAll(",", "")))}.`}
        </p>
      )}
      {days < DISPUTE_DAYS && <p className="warn">A dispute can take up to 9 days, so this option could end before you are paid.</p>}
      <button className="cta solid">Request this option</button>
    </form>
  );
}

function Details({ o, option, market, now, isFreelancer, act }: { o: OrderDetail; option: Option; market?: number; now: number; isFreelancer: boolean; act: Act }) {
  const { approve, sendOption } = useWallet();
  const id = BigInt(option.id);
  const closed = CLOSED.includes(o.status);
  const active = option.status === "Active";
  const ended = now > option.expiry;
  const usable = min(BigInt(o.paidToFreelancer), BigInt(option.notional));
  const maxExtra = Math.floor((now + 120 * DAY - option.expiry) / DAY);
  const pending = option.pendingPremium !== "0";
  const used = o.events.find((e) => e.name === "OptionExercised")?.args;

  return (
    <>
      <dl>
        <dt>Status</dt><dd>{OPTION_TEXT[option.status]}</dd>
        <dt>Locked rate</dt><dd>{rate(option.strike)} per USDC</dd>
        {isFreelancer && <><dt>Premium</dt><dd>{usdc(option.premium)}</dd></>}
        <dt>Ends</dt><dd>{time(option.expiry)}</dd>
        {active && o.status === "Active" && <><dt>Latest deadline</dt><dd>{time(option.expiry - MIN_DAYS * DAY)}</dd></>}
        {used && <><dt>Swapped</dt><dd>{usdc(String(used.usdcAmount))} for {rupiah(String(used.toFreelancer))}</dd></>}
      </dl>

      {isFreelancer && option.status === "Requested" && (
        <div>
          <p className="muted">{o.status === "Active" ? "Your premium is held by the contract until a seller accepts." : "The order moved on before a seller accepted. Take your premium back."}</p>
          <button className="cta" onClick={() => act(() => sendOption("cancelRequest", id), "Request cancelled. Your premium is back.")}>Cancel and take back the premium</button>
        </div>
      )}

      {isFreelancer && active && closed && usable > 0n && !ended && (
        <form onSubmit={onSubmit((f) => act(async () => {
          const amount = parseUsdc(String(f.get("amount")));
          await approve("token", "options", amount);
          await sendOption("exercise", id, amount);
        }, "Swapped at your locked rate."))}>
          <div className="compare">
            <p><small>With your option</small>{rupiah(toRupiah(usable, option.strike))}</p>
            <p><small>At the market rate</small>{market ? rupiah(toRupiah(usable, market)) : "…"}</p>
          </div>
          {market !== undefined && (
            <p>{market < Number(option.strike) ? "The market is below your rate, so using the option pays more." : market > Number(option.strike) ? "The market is above your rate, so keep your USDC and let the option end." : "Both pay the same right now."}</p>
          )}
          <label>USDC to swap (up to {usdc(usable)})<input name="amount" inputMode="decimal" required defaultValue={Number(usable) / 1e6} /><span className="muted">You can use the option once. The rest of the rupiah goes back to the seller.</span></label>
          <button className={market !== undefined && market < Number(option.strike) ? "cta solid" : "cta"}>Swap at {rate(option.strike)}</button>
        </form>
      )}
      {active && closed && usable === 0n && <p className="muted">The freelancer was not paid, so the option ends and the rupiah goes back to the seller.</p>}
      {active && ended && <p className="muted">The option has ended. The rupiah goes back to the seller.</p>}

      {isFreelancer && pending && (
        <div>
          <p className="muted">You offered {usdc(option.pendingPremium)} to extend the option to {time(option.pendingExpiry)}.</p>
          <button className="cta" onClick={() => act(() => sendOption("cancelExpiry", id), "Request cancelled. The extra premium is back.")}>Cancel this request</button>
        </div>
      )}
      {isFreelancer && active && !pending && !ended && o.status === "Active" && maxExtra >= 1 && (
        <form onSubmit={onSubmit((f) => act(async () => {
          const premium = parseUsdc(String(f.get("premium")));
          await approve("token", "options", premium);
          await sendOption("requestExpiry", id, BigInt(option.expiry + Number(f.get("days")) * DAY), premium);
        }, "Request sent to the seller."))}>
          <h3>Extend the option</h3>
          <label>Extra days<input name="days" type="number" min={1} max={maxExtra} defaultValue={Math.min(7, maxExtra)} required /></label>
          <label>Extra premium (USDC)<input name="premium" inputMode="decimal" required defaultValue="5" /></label>
          <button className="cta">Ask the seller</button>
        </form>
      )}
    </>
  );
}
