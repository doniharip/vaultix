"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, type FreelancerDetail } from "@/lib/api";
import { STATUS_TEXT, stars, usdc } from "@/lib/format";
import { ChainLink, Copy, useAction, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export default function FreelancerPage() {
  const { wallet } = useParams<{ wallet: string }>();
  const { me, isLocal } = useWallet();
  const { data: freelancer, error } = usePoll(() => api<FreelancerDetail>(`/freelancers/${wallet}`), wallet, 10_000);
  const [contact, setContact] = useState<{ whatsapp: string; other: string } | null>(null);
  const { busy, run, status } = useAction();
  if (error) return <p className="bad">{error}</p>;
  if (!freelancer) return <p>Loading…</p>;
  return (
    <>
      <h1>{freelancer.name}</h1>
      <p className="lead">{freelancer.bio}</p>
      <section>
        <h2>Track record</h2>
        <dl>
          <dt>Wallet</dt><dd><ChainLink kind="address" value={freelancer.wallet} /></dd>
          <dt>Skills</dt><dd>{freelancer.skills.map((k) => `${k.skill} (${k.detail})`).join(", ") || "None listed"}</dd>
          {freelancer.portfolio && <><dt>Portfolio</dt><dd><a href={freelancer.portfolio} target="_blank" rel="noreferrer nofollow">{freelancer.portfolio}</a></dd></>}
          <dt>Rating</dt><dd>{freelancer.stats.rating === null ? "No ratings yet" : `${freelancer.stats.rating.toFixed(1)} from ${freelancer.stats.ratingCount} ${freelancer.stats.ratingCount === 1 ? "rating" : "ratings"}`}</dd>
          <dt>Orders</dt><dd>{freelancer.stats.completed} completed, {freelancer.stats.refunded} refunded, {freelancer.stats.disputed} disputed</dd>
        </dl>
      </section>
      <section>
        <h2>Contact</h2>
        {contact ? (
          <>
            {contact.whatsapp && <p>WhatsApp: <a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noreferrer">+{contact.whatsapp}</a></p>}
            {contact.other && <p>{contact.other}</p>}
            {me && me.wallet !== freelancer.wallet && (
              <div className="proposal">
                <h3>Ready to hire {freelancer.name}?</h3>
                {me.name
                  ? <><p>Agree on the job in a private chat, and send your wallet address there. {freelancer.name} needs it to create your order.</p><p><code className="address-text">{me.wallet}</code></p><Copy value={me.wallet} label="Copy my address" /></>
                  : <p><Link href="/app/account">Save your profile</Link> first. Without it, {freelancer.name} cannot create an order for you.</p>}
              </div>
            )}
          </>
        ) : me ? (
          <button className="cta" disabled={busy} onClick={() => run(async () => setContact(await api(`/freelancers/${wallet}/contact`)))}>Show contact</button>
        ) : (
          <p>{isLocal ? "Pick a role above and choose Enter demo to see contact details." : "Connect a wallet above to see contact details."}</p>
        )}
        {status}
        <p className="muted">Once you agree on a job, the freelancer creates an order for your wallet address. Never send money outside the escrow.</p>
      </section>
      <section>
        <h2>Ratings and reviews</h2>
        {freelancer.reviews.length === 0 && <p>None yet.</p>}
        <div className="list">
          {freelancer.reviews.map((r) => (
            <article className="item" key={r.orderId}>
              <div>
                <p><span role="img" aria-label={`${r.stars} out of 5 stars`}>{stars(r.stars)}</span></p>
                {r.text && <p>{r.text}</p>}
                <p className="muted">{r.category ?? "Order"} · {usdc(r.price)} · {STATUS_TEXT[r.status]}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
