"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { keccak256, stringToHex, zeroHash, type Hex } from "viem";
import { api, type AppConfig, type Evidence, type OrderDetail } from "@/lib/api";
import { parseUsdc, span, STATUS_TEXT, stars, time, usdc } from "@/lib/format";
import { ChainLink, onSubmit, RequireLogin, useAction, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";
import { History } from "./history";
import { OptionPanel } from "./option";

const HOUR = 3_600;
const DAY = 24 * HOUR;

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  return <RequireLogin><OrderView id={id} /></RequireLogin>;
}

function OrderView({ id }: { id: string }) {
  const { me } = useWallet();
  const { data, error, refresh } = usePoll(
    async () => {
      const [order, evidence, config] = await Promise.all([
        api<OrderDetail>(`/orders/${id}`),
        api<Evidence[]>(`/orders/${id}/evidence`),
        api<AppConfig>("/config"),
      ]);
      return { order, evidence, offset: config.chainTime - Date.now() / 1_000, negotiationWindow: config.negotiationWindow };
    },
    `${id}:${me!.wallet}`,
  );
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1_000);
    return () => clearInterval(timer);
  }, []);

  if (!data) return <p className={error ? "bad" : ""}>{error || "Loading…"}</p>;
  const { order: o, evidence } = data;
  // The contract uses block time, so countdowns follow that clock.
  const now = Date.now() / 1_000 + data.offset;
  return (
    <>
      <h1>Order <strong>#{o.id}</strong></h1>
      <Track o={o} />
      <p className="order-state"><strong>{STATUS_TEXT[o.status]}</strong> <Countdown o={o} now={now} negotiationWindow={data.negotiationWindow} /></p>
      {error && <p className="bad">This may be out of date: {error}</p>}
      {o.payout && (
        <section>
          <h2>Who received what</h2>
          <div className="payout">
            <p>{usdc(o.payout.toFreelancer).replace(" USDC", "")}<small>USDC to freelancer</small></p>
            <p>{usdc(o.payout.toClient).replace(" USDC", "")}<small>USDC to client</small></p>
            <p>{usdc(o.payout.fee).replace(" USDC", "")}<small>USDC platform fee</small></p>
          </div>
          {o.reason && <p>Arbiter&apos;s reason: {o.reason}</p>}
          {o.stars > 0 && <p>Rating: <span role="img" aria-label={`${o.stars} out of 5 stars`}>{stars(o.stars)}</span></p>}
          {o.review && <p>Review: {o.review}</p>}
        </section>
      )}
      <div className="order-grid">
        <Actions o={o} evidence={evidence} now={now} refresh={refresh} />
        <div>
          <OptionPanel o={o} now={now} refresh={refresh} />
          <Terms o={o} />
          <History o={o} />
          {evidence.length > 0 && (
            <section>
              <h2>Files and evidence</h2>
              {evidence.map((e) => (
                <div className="proof" key={e.id}>
                  <p className="muted">From the {e.uploader === o.freelancer ? "freelancer" : "client"}</p>
                  {e.text !== null ? <p>{e.text}</p> : <img className="evidence" src={`/api/evidence/${e.id}`} alt="Uploaded file" />}
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

/** Four fixed stages. Orders that end early still show where they stopped. */
function Track({ o }: { o: OrderDetail }) {
  const labels = ["Offer", "In progress", o.disputedAt ? "Dispute" : "Review", "Closed"];
  const at = { Created: 0, Active: 1, Submitted: 2, Disputed: 2 }[o.status] ?? 3;
  return (
    <ol className="track" aria-label="Order progress">
      {labels.map((label, i) => (
        <li key={label} className={i < at || at === 3 ? (i === 3 ? "past now" : "past") : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>{label}</li>
      ))}
    </ol>
  );
}

function Countdown({ o, now, negotiationWindow }: { o: OrderDetail; now: number; negotiationWindow: number }) {
  const arbiterOpens = o.disputedAt + negotiationWindow;
  const until = (limit: number, before: string, after: string) => (now <= limit ? `${before} ${span(limit - now)}` : after);
  switch (o.status) {
    case "Created":
      return <>({until(o.fundBy, "offer expires in", "offer expired")})</>;
    case "Active":
      return now <= o.deadline
        ? <>(due in {span(o.deadline - now)}, {time(o.deadline)})</>
        : <>({until(o.deadline + 48 * HOUR, "past the deadline, the client can choose what happens for another", "past the deadline, anyone can close it")})</>;
    case "Submitted":
      return <>({until(o.reviewDeadline, "pays the freelancer automatically in", "ready to be paid to the freelancer")})</>;
    case "Disputed":
      return now <= arbiterOpens
        ? <>(negotiation ends in {span(arbiterOpens - now)})</>
        : <>({until(arbiterOpens + 7 * DAY, "the arbiter has to decide within", "the arbiter did not respond, the funds can be split in half")})</>;
    default:
      return o.endedAt ? <>({time(o.endedAt)})</> : null;
  }
}

/** Recalculated in the browser, so users do not have to trust the backend. */
function termsValid(o: OrderDetail) {
  const a = o.agreement;
  if (keccak256(stringToHex(a.termsJson)) !== o.termsHash) return false;
  const signed = JSON.parse(a.termsJson);
  const fields = ["freelancer", "client", "category", "deliverable", "notes", "price", "duration"] as const;
  return fields.every((key) => signed[key] === a[key]) && a.price === o.price;
}

function Terms({ o }: { o: OrderDetail }) {
  const a = o.agreement;
  return (
    <section>
      <h2>Agreement</h2>
      <dl>
        <dt>Freelancer</dt><dd>{o.freelancerName} <ChainLink kind="address" value={o.freelancer} /></dd>
        <dt>Client</dt><dd>{o.clientName} <ChainLink kind="address" value={o.client} /></dd>
        <dt>Type of work</dt><dd>{a.category}</dd>
        <dt>Deliverable</dt><dd>{a.deliverable}</dd>
        {a.notes && <><dt>Notes</dt><dd>{a.notes}</dd></>}
        <dt>Price</dt><dd>{usdc(o.price)} (the freelancer pays a {o.feeBps / 100}% fee)</dd>
        <dt>Time to finish</dt><dd>{span(o.duration)}</dd>
      </dl>
      {termsValid(o)
        ? <p className="good">The agreement matches the hash on the blockchain.</p>
        : <p className="bad">The agreement does NOT match the blockchain. Do not deposit.</p>}
    </section>
  );
}

function Actions({ o, evidence, now, refresh }: { o: OrderDetail; evidence: Evidence[]; now: number; refresh: () => Promise<void> }) {
  const { me, send, approve, chainOrder, config } = useWallet();
  const { busy, run, status } = useAction();
  const id = BigInt(o.id);
  const isFreelancer = me!.wallet === o.freelancer;
  const isClient = me!.wallet === o.client;
  const isParty = isFreelancer || isClient;
  const isArbiter = me!.wallet === config!.arbiter;
  const lateLimit = o.deadline + 48 * HOUR;
  const maxDeadline = Math.min(now + 90 * DAY, o.option?.status === "Active" ? o.option.expiry - 3 * DAY : Infinity);
  const roomHours = Math.floor((maxDeadline - Math.max(now, o.deadline)) / HOUR);
  const arbiterOpens = o.disputedAt + config!.negotiationWindow;
  const arbiterEnds = arbiterOpens + 7 * DAY;
  const ended = ["Completed", "Refunded", "Settled", "Resolved"].includes(o.status);

  /** A transaction only returns once the backend knows it, so the refreshed order is up to date. */
  const act = (task: () => Promise<unknown>, done: string) =>
    run(async () => {
      await task();
      await refresh();
      return done;
    });

  const uploadText = async (text: string) =>
    (await api<Evidence>(`/orders/${o.id}/evidence`, { raw: text, type: "text/plain" })).hash;

  async function uploadAll(form: FormData): Promise<Hex> {
    const image = form.get("image");
    if (image instanceof File && image.size > 0) {
      if (image.size > 4 * 1024 * 1024) throw new Error("Images can be up to 4 MB");
      await api(`/orders/${o.id}/evidence`, { raw: image, type: image.type });
    }
    const text = String(form.get("text") ?? "").trim();
    return text ? uploadText(text) : zeroHash;
  }

  async function fund() {
    // Check the blockchain directly before any money moves.
    const real = await chainOrder(o.id);
    if (!termsValid(o) || real.termsHash !== o.termsHash || real.price !== BigInt(o.price) || real.freelancer !== o.freelancer)
      throw new Error("The agreement does not match the blockchain. The deposit was cancelled.");
    await approve("token", "escrow", real.price);
    await send("fundOrder", id, o.termsHash);
  }

  const share = (form: FormData) => parseUsdc(String(form.get("price")));
  const shareField = (
    <label>
      Part of the price for the freelancer (up to {usdc(o.price)})
      <input name="price" inputMode="decimal" required />
      <span className="muted">The rest goes back to the client.</span>
    </label>
  );
  const starField = (
    <label>Rating
      <select name="stars" required defaultValue="">
        <option value="" disabled>Choose</option>
        {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {stars(n)}</option>)}
      </select>
    </label>
  );
  const evidenceFields = (label: string, required: boolean) => (
    <>
      <label>{label}<textarea name="text" maxLength={2000} required={required} /></label>
      <label>Image (optional, up to 4 MB)<input type="file" name="image" accept="image/png,image/jpeg,image/webp" /></label>
    </>
  );

  const canConfirm = isClient && (o.status === "Active" || o.status === "Submitted");
  const canRate = ended && isClient && o.stars === 0 && now <= o.endedAt + 14 * DAY;
  const canReview = ended && isClient && o.stars > 0 && !o.review;
  const nothing =
    (o.status === "Created" && isClient && now > o.fundBy) ||
    o.status === "Cancelled" ||
    (ended && !canRate && !canReview);

  return (
    <section>
      <h2>What you can do</h2>
      {status}
      <fieldset disabled={busy}>
        {o.status === "Created" && isFreelancer && (
          <div>
            <p className="muted">Waiting for the client to deposit.</p>
            <button className="cta" onClick={() => act(() => send("cancelOrder", id), "Order cancelled.")}>Cancel this offer</button>
          </div>
        )}
        {o.status === "Created" && isClient && now <= o.fundBy && (
          <div>
            <p className="muted">
              Read the agreement first. Your payment stays in escrow until you accept the work. If nothing is delivered by the deadline, you can take all of it back.
            </p>
            <button className="cta solid" onClick={() => act(fund, "Deposit complete. The deadline is now counting.")}>Accept and deposit {usdc(o.price)}</button>
          </div>
        )}

        {o.status === "Active" && isFreelancer && now <= o.deadline && (
          <form onSubmit={onSubmit((f) => act(async () => send("submitWork", id, await uploadAll(f)), "Work delivered."))}>
            <h3>Deliver the work</h3>
            {evidenceFields("Links to the files, and anything the client should know", true)}
            <button className="cta solid">Deliver</button>
          </form>
        )}

        {canConfirm && (
          <form onSubmit={onSubmit((f) => act(() => send("confirmCompletion", id, Number(f.get("stars"))), "The freelancer has been paid."))}>
            <h3>Accept the work</h3>
            {starField}
            <label className="row">
              <input type="checkbox" required />
              I checked the result. The funds are paid right away and cannot be taken back.
            </label>
            <button className="cta solid">Accept and pay the freelancer</button>
          </form>
        )}

        {o.status === "Active" && now > o.deadline && (isClient || now > lateLimit) && (
          <button className="cta" onClick={() => act(() => send("claimRefund", id), "The client has been refunded in full.")}>Refund the client in full</button>
        )}
        {o.status === "Active" && isClient && now <= lateLimit && o.extension && o.extension > now && o.extension <= maxDeadline && (
          <div className="proposal">
            <p>The freelancer asks to move the deadline to {time(o.extension)}.</p>
            <button className="cta solid" onClick={() => act(() => send("extendDeadline", id, BigInt(o.extension!)), "Deadline extended.")}>Agree to the new deadline</button>
          </div>
        )}
        {o.status === "Active" && ((isClient && now <= lateLimit) || (isFreelancer && now <= o.deadline)) && (
          roomHours < 1 ? (
            <p className="muted">The deadline cannot move, because the option ends 3 days after it. {isFreelancer ? "Extend the option first to make room." : "The freelancer has to extend the option first."}</p>
          ) : (
            <form onSubmit={onSubmit((f) => act(
              () => send(isClient ? "extendDeadline" : "requestExtension", id, BigInt(Math.floor(Math.max(now, o.deadline)) + Number(f.get("hours")) * HOUR)),
              isClient ? "Deadline extended." : "Request sent to the client.",
            ))}>
              <h3>{isClient ? "Give more time" : "Ask for more time"}</h3>
              <label>
                Extra hours
                <input name="hours" type="number" min={1} max={roomHours} defaultValue={Math.min(24, roomHours)} required />
                <span className="muted">Up to {span(roomHours * HOUR)}{o.option?.status === "Active" && ", so the option still covers your payment"}.</span>
              </label>
              <button className="cta">{isClient ? "Extend" : "Ask the client"}</button>
              {isFreelancer && o.extension && <p className="muted">You asked for {time(o.extension)}. Waiting for the client.</p>}
            </form>
          )
        )}
        {o.status === "Submitted" && now > o.reviewDeadline && (
          <button className="cta" onClick={() => act(() => send("claimAfterReview", id), "The freelancer has been paid.")}>Pay the freelancer</button>
        )}

        {o.status === "Submitted" && isClient && now <= o.reviewDeadline && (
          <form onSubmit={onSubmit((f) => act(async () => send("rejectWork", id, await uploadAll(f)), "Work rejected. The payment stays locked."))}>
            <h3>Reject the work</h3>
            <p className="muted">You can still agree on a revision or a split. If you cannot, the arbiter decides.</p>
            {evidenceFields("What does not match the agreement?", true)}
            <button className="cta">Reject</button>
          </form>
        )}
        {o.status === "Submitted" && isFreelancer && now <= o.reviewDeadline && <p>The client is checking your work. If they stay silent, you are paid automatically.</p>}

        {o.status === "Disputed" && o.settlement && (
          <div className="proposal">
            <p>
              The {o.settlement.proposer === o.freelancer ? "freelancer" : "client"} proposes: {usdc(o.settlement.priceToFreelancer)} for the freelancer, and{" "}
              {usdc(BigInt(o.price) - BigInt(o.settlement.priceToFreelancer))} back to the client.
            </p>
            {isParty && o.settlement.proposer !== me!.wallet && (
              <button className="cta solid" onClick={() => act(
                () => send("acceptSettlement", id, BigInt(o.settlement!.priceToFreelancer)),
                "Settlement accepted. The funds have been split.",
              )}>Accept this split</button>
            )}
          </div>
        )}
        {o.status === "Disputed" && isParty && (
          <form onSubmit={onSubmit((f) => act(async () => send("proposeSettlement", id, share(f)), "Proposal sent."))}>
            <h3>Propose a split</h3>
            <p className="muted">If the client is happy after a revision, agree on the full price.</p>
            {shareField}
            <button className="cta">Send proposal</button>
          </form>
        )}
        {o.status === "Disputed" && isArbiter && (
          now > arbiterOpens && now <= arbiterEnds ? (
            <form onSubmit={onSubmit((f) => act(async () => {
              const price = share(f);
              const { reasonHash } = await api<{ reasonHash: Hex }>(`/arbiter/disputes/${o.id}/reason`, { json: { text: f.get("reason") } });
              await send("resolveDispute", id, price, reasonHash);
            }, "Decision saved. The funds have been split."))}>
              <h3>Arbiter&apos;s decision</h3>
              {shareField}
              <label>Reason (both sides can see this)<textarea name="reason" required minLength={10} maxLength={2000} /></label>
              <button className="cta solid">Decide</button>
            </form>
          ) : now <= arbiterOpens && <p>The arbiter can decide after the negotiation period.</p>
        )}
        {o.status === "Disputed" && now > arbiterEnds && (
          <button className="cta" onClick={() => act(() => send("resolveByTimeout", id), "The funds were split in half.")}>Split the funds in half</button>
        )}

        {canRate && (
          <form onSubmit={onSubmit((f) => act(() => send("rateOrder", id, Number(f.get("stars"))), "Rating saved."))}>
            {starField}
            <button className="cta">Rate the freelancer</button>
          </form>
        )}
        {canReview && (
          <form onSubmit={onSubmit((f) => act(() => api(`/orders/${o.id}/review`, { json: { text: f.get("text") } }), "Review saved."))}>
            <label>Review (optional)<textarea name="text" required maxLength={1000} /></label>
            <button className="cta">Post review</button>
          </form>
        )}
        {isParty && o.status === "Disputed" && evidence.filter((e) => e.uploader === me!.wallet).length < 10 && (
          <form onSubmit={onSubmit((f) => act(() => uploadAll(f), "Evidence added."))}>
            <h3>Add evidence</h3>
            {evidenceFields("Explanation", false)}
            <button className="cta">Upload</button>
          </form>
        )}
        {isFreelancer && ["Active", "Submitted", "Disputed"].includes(o.status) && (
          <form onSubmit={onSubmit(() => act(() => send("refundClient", id), "The client has been refunded in full."))}>
            <h3>Cannot finish this?</h3>
            <label className="row"><input type="checkbox" required />Return the full {usdc(o.price)} to the client. This closes the order and cannot be undone.</label>
            <button className="cta">Refund the client</button>
          </form>
        )}
        {nothing && <p>{ended || o.status === "Cancelled" ? "This order is closed." : "This offer has expired."}</p>}
      </fieldset>
    </section>
  );
}
