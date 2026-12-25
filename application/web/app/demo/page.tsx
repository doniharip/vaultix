"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type Freelancer } from "@/lib/api";
import { usdc } from "@/lib/format";
import { usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

export default function FreelancersPage() {
  const { config, me, isLocal } = useWallet();
  const [category, setCategory] = useState("");
  const { data, error } = usePoll(() => api<Freelancer[]>(`/freelancers${category ? `?category=${encodeURIComponent(category)}` : ""}`), category, 10_000);
  return (
    <>
      <h1>Find a <strong>freelancer</strong></h1>
      {isLocal && !me && (
        <section>
          <h2>How to run through a deal</h2>
          <ol className="guide">
            <li>Enter as <strong>Demo Client</strong> and copy the wallet address from Account.</li>
            <li>Enter as <strong>Demo Freelancer A</strong>, open New order, and send an order to that address.</li>
            <li>Switch to the client to deposit. Back as the freelancer, open the order and lock today&apos;s rate if you like.</li>
            <li>Enter as <strong>Demo Option Seller</strong> to accept that request under Options.</li>
            <li>Deliver the work, accept it as the client, then change the market rate under Options and decide whether to swap.</li>
            <li>To see a dispute, reject the work as the client and decide it as the <strong>Arbiter</strong>.</li>
          </ol>
        </section>
      )}
      <label className="filter">
        Skill
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All skills</option>
          {config?.categories.map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      {error && <p className="bad">{error}</p>}
      {data?.length === 0 && <p>No freelancers with this skill yet.</p>}
      <div className="list">
        {data?.map((freelancer) => (
          <article className="item" key={freelancer.wallet}>
            <div>
              <h2><Link href={`/demo/freelancers/${freelancer.wallet}`}>{freelancer.name}</Link></h2>
              <p>{freelancer.skills.map((k) => `${k.skill} (${k.detail})`).join(", ")}</p>
              <p className="muted">
                {freelancer.stats.completed} completed · {freelancer.stats.refunded} refunded · {freelancer.stats.disputed} disputed · {usdc(freelancer.stats.volume)} completed volume
              </p>
            </div>
            <p className="figure">
              {freelancer.stats.rating === null ? <small>No ratings yet</small> : <>{freelancer.stats.rating.toFixed(1)}<small>{freelancer.stats.ratingCount} {freelancer.stats.ratingCount === 1 ? "rating" : "ratings"}</small></>}
            </p>
          </article>
        ))}
      </div>
    </>
  );
}
