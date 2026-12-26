"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type Freelancer } from "@/lib/api";
import { usdc } from "@/lib/format";
import { usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";
import { Start } from "./start";

export default function FreelancersPage() {
  const { config, me } = useWallet();
  const [category, setCategory] = useState("");
  const { data, error } = usePoll(() => api<Freelancer[]>(`/freelancers${category ? `?category=${encodeURIComponent(category)}` : ""}`), category, 10_000);
  return (
    <>
      <h1>Find a <strong>freelancer</strong></h1>
      <Start />
      <label className="filter">
        Skill
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All skills</option>
          {config?.categories.map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      {error && <p className="bad">{error}</p>}
      {data?.length === 0 && (
        <p className="empty">
          {category ? "No freelancers with this skill yet." : "No freelancers yet."}{" "}
          {!me?.isFreelancer && <>Are you one? {me ? <Link href="/app/account">Turn on the freelancer role</Link> : "Connect your wallet and turn on the freelancer role"} to be listed here.</>}
        </p>
      )}
      <div className="list">
        {data?.map((freelancer) => (
          <article className="item" key={freelancer.wallet}>
            <div>
              <h2><Link href={`/app/freelancers/${freelancer.wallet}`}>{freelancer.name}</Link></h2>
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
