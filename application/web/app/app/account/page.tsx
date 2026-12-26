"use client";

import Link from "next/link";
import { api, type Me, type Notification } from "@/lib/api";
import { formatEther } from "viem";
import { rupiah, usdc } from "@/lib/format";
import { ChainLink, Copy, onSubmit, RequireLogin, useAction, usePoll } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";
import { FAUCETS } from "../start";

export default function AccountPage() {
  return <RequireLogin><Account /></RequireLogin>;
}

function Account() {
  const { me, config, balance, faucet, refreshMe, explorer, network } = useWallet();
  const wallet = usePoll(balance, me!.wallet);
  const inbox = usePoll(() => api<Notification[]>("/notifications"), me!.wallet);
  const token = useAction();
  const profile = useAction();

  const save = (form: FormData) =>
    profile.run(async () => {
      await api<Me>("/me", {
        method: "PATCH",
        json: {
          name: String(form.get("name")).trim(),
          bio: form.get("bio"),
          isFreelancer: form.get("isFreelancer") === "on",
          isSeller: form.get("isSeller") === "on",
          portfolio: String(form.get("portfolio")).trim(),
          skills: config!.categories
            .filter((c) => form.get(`skill:${c}`) === "on")
            .map((c) => ({ skill: c, detail: String(form.get(`detail:${c}`)).trim() })),
          contact: { whatsapp: String(form.get("whatsapp")).replace(/\D/g, ""), other: form.get("other") },
        },
      });
      await refreshMe();
      return "Profile saved.";
    });

  return (
    <>
      <h1>Your <strong>account</strong></h1>
      <section>
        <h2>Wallet</h2>
        <dl>
          <dt>Address</dt><dd>{me!.wallet}{explorer && <> <ChainLink kind="address" value={me!.wallet} /></>}</dd>
          <dt>ETH for gas</dt><dd>{wallet.data === null ? "…" : Number(formatEther(wallet.data.eth)).toLocaleString("en-US", { maximumFractionDigits: 5 })}</dd>
          <dt>USDC</dt><dd>{wallet.data === null ? "…" : usdc(wallet.data.usdc)}</dd>
          <dt>Rupiah</dt><dd>{wallet.data === null ? "…" : rupiah(wallet.data.rupiah)}</dd>
        </dl>
        {wallet.data?.eth === 0n && explorer && <p className="warn">You need a little ETH before anything else. Get it for free from a <a href={FAUCETS} target="_blank" rel="noreferrer">{network} faucet</a>.</p>}
        <div className="buttons">
          <Copy value={me!.wallet} label="Copy my address" />
          <button className="cta" disabled={token.busy} onClick={() => token.run(async () => { await faucet("token"); await wallet.refresh(); return "10,000 MockUSDC received."; })}>
            Get 10,000 MockUSDC
          </button>
          <button className="cta" disabled={token.busy} onClick={() => token.run(async () => { await faucet("rupiah"); await wallet.refresh(); return "Rp200,000,000 in MockIDR received."; })}>
            Get Rp200,000,000 MockIDR
          </button>
        </div>
        {token.status}
      </section>
      <section>
        <h2>Notifications</h2>
        {inbox.data?.length === 0 && <p>None yet.</p>}
        <ul className="inbox">
          {inbox.data?.map((n) => (
            <li key={n.id}>
              <Link href={`/app/orders/${n.orderId}`} onClick={() => void api(`/notifications/${n.id}`, { method: "PATCH" }).catch(() => null)}>
                {n.read ? n.text : <strong>{n.text}<span className="sr-only"> (unread)</span></strong>}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Profile</h2>
        <p className="muted">Clients only need a name and a contact. Turn on a role below if you want to work as a freelancer or sell options.</p>
        <form className="wide" key={me!.wallet} onSubmit={onSubmit(save)}>
          <label>Name<input name="name" required minLength={2} maxLength={50} defaultValue={me!.name} /></label>
          <label>WhatsApp, with country code and no +<input name="whatsapp" inputMode="numeric" placeholder="1555…" defaultValue={me!.contact.whatsapp} /></label>
          <label className="full">Other contact<input name="other" maxLength={120} placeholder="Telegram, email or similar" defaultValue={me!.contact.other} /></label>
          <label className="full">Bio<textarea name="bio" maxLength={500} defaultValue={me!.bio} /></label>
          <label className="full">Portfolio link<input name="portfolio" type="url" pattern="https://.+" maxLength={200} placeholder="https://" defaultValue={me!.portfolio} /></label>
          <label className="row full"><input type="checkbox" name="isFreelancer" defaultChecked={me!.isFreelancer} />I am a freelancer</label>
          <label className="row full"><input type="checkbox" name="isSeller" defaultChecked={me!.isSeller} />I sell options and lock rupiah for freelancers</label>
          {config!.categories.map((c) => {
            const own = me!.skills.find((x) => x.skill === c);
            return (
              <div key={c} className="skill">
                <label className="row"><input type="checkbox" name={`skill:${c}`} defaultChecked={!!own} />{c}</label>
                <input name={`detail:${c}`} aria-label={`What you do in ${c}`} placeholder="What you do" maxLength={60} defaultValue={own?.detail} />
              </div>
            );
          })}
          <div className="full">
            <p className="muted">Only signed-in users can see your contact details. For now, changes are lost when the backend restarts.</p>
            <button className="cta solid" disabled={profile.busy}>Save profile</button>
            {profile.status}
          </div>
        </form>
      </section>
    </>
  );
}
