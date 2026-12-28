import Link from "next/link";
import { Contracts } from "@/components/contracts";
import { Hero } from "@/components/hero";
import { Headline, Reveal } from "@/components/reveal";
import { Flow, RateChart, Rules, Terminal, Unanswered, type Story } from "@/components/scenes";
import { Simulation } from "@/components/simulation";
import "./landing.css";
import "./scenes.css";

const RISKS: { side: string; without: Story; safe: Story; points: string[][] }[] = [
  {
    side: "If you are the freelancer",
    without: {
      label: "Without Vaultix, a freelancer writes three messages over nine days. The client starts to type but never answers, keeps the files and does not pay.",
      messages: [["Day 1", "All files are delivered!"], ["Day 4", "Did everything arrive?"], ["Day 9", "Hello? When will you pay?"]],
      ending: ["Scammed", "The client has your files and is gone."],
    },
    safe: {
      label: "With Vaultix, the client does not answer either. After 48 hours the escrow pays the freelancer 950 USDC.",
      messages: [["Day 1", "All files are delivered!"], ["Day 2", "Did everything arrive?"]],
      escrow: { limit: "48-hour limit", pays: "950" },
      ending: ["Paid", "950 USDC on day 3, after the 5% fee."],
    },
    points: [
      ["You work first.", "The files are delivered, and the client stops replying."],
      ["You live on rupiah.", "If USDC falls from Rp16,000 to Rp15,000, a 1,000 USDC job is suddenly worth Rp1,000,000 less."],
    ],
  },
  {
    side: "If you are the client",
    without: {
      label: "Without Vaultix, a client writes three messages over nine days. The freelancer starts to type but never answers, and keeps the deposit.",
      messages: [["Day 1", "I just sent the deposit."], ["Day 5", "How is it going?"], ["Day 9", "Can I have my money back?"]],
      ending: ["Scammed", "The freelancer has your money and is gone."],
    },
    safe: {
      label: "With Vaultix, the freelancer does not answer either. After the deadline the client takes all 1,000 USDC back from the escrow.",
      messages: [["Day 1", "I just sent the deposit."], ["Day 5", "How is it going?"]],
      escrow: { limit: "Deadline: day 7", pays: "1,000" },
      ending: ["Refunded", "You take back all 1,000 USDC."],
    },
    points: [
      ["You pay first.", "The deposit is gone, and the work never arrives."],
      ["You are in another country.", "Chasing a refund costs more than the job did."],
    ],
  },
];

const RULES = [
  ["Payment is locked first", "The client deposits the full price before work starts. After that, only the rules of the contract can move it."],
  ["No delivery, full refund", "If nothing is delivered by the deadline, the client takes back every USDC. No arbiter needed."],
  ["Silence does not freeze money", "If the client never reviews delivered work, the freelancer is paid after 48 hours."],
  ["Rejected work gets a fair look", "Both sides can agree on a split. If they cannot, an arbiter decides, and can only divide the money between them."],
];

/** Same numbers as the contract tests: price 1,000 USDC, fee 5%. */
const PAYOUTS = [
  ["Work accepted", 950, 0, 50],
  ["Nothing delivered", 0, 1000, 0],
  ["Both agree on 60%", 570, 400, 30],
  ["Arbiter awards 60%", 600, 400, 0],
] as const;

const OPTION_RULES = [
  ["The freelancer pays a premium", "For example 20 USDC, to keep the right to swap at Rp16,000 until a set date."],
  ["The seller locks the rupiah", "All of it goes into the contract up front, so the promise is always covered."],
  ["The freelancer chooses", "If the rate falls, swap at the locked rate. If it rises, sell at the market and let the option end."],
  ["The seller keeps the premium", "Even if the job is refunded. Unused rupiah goes straight back to them."],
];

/** 950 USDC at each rate, before the premium. */
const RATES = [
  ["Falls to Rp15,000", "Rp14,250,000", "Rp15,200,000", "Swap"],
  ["Stays at Rp16,000", "Rp15,200,000", "Rp15,200,000", "Either"],
  ["Rises to Rp17,000", "Rp16,150,000", "Rp16,150,000", "Sell at market"],
] as const;

export default function Landing() {
  return (
    <main className="landing">
      <Hero />
      <Reveal />

      <section className="block split" id="about">
        <h2 data-reveal=""><Headline light="Paid in dollars." bold="Living in rupiah." /></h2>
        <div className="copy">
          <p data-reveal="">
            Indonesian freelancers win clients all over the world, then take on two risks alone: whether the client will
            pay, and what the payment will be worth when it arrives.
          </p>
          <p data-reveal="">
            Vaultix handles both. The client&apos;s USDC is locked in a smart contract until the work is settled, and the
            freelancer can buy an option that locks the rupiah rate.
          </p>
        </div>
      </section>
      <div className="wide" data-reveal=""><Flow /></div>

      <section className="block" aria-labelledby="background">
        <h2 id="background" data-reveal=""><Headline light="Someone always" bold="goes first" /></h2>
        <div className="risks">
          {RISKS.map(({ side, without, safe, points }) => (
            <div key={side}>
              <h3 data-reveal="">{side}</h3>
              <Unanswered without={without} safe={safe} />
              {points.map(([title, text]) => <p key={title} data-reveal=""><strong>{title}</strong> {text}</p>)}
            </div>
          ))}
        </div>
      </section>

      <section className="block pinned" id="solution">
        <Rules rules={RULES}>
          <h2 data-reveal=""><Headline light="Lock the payment." bold="Pay by the rules." /></h2>
        </Rules>
        <div className="payouts">
          <table>
            <caption data-reveal="">Who receives what, for a 1,000 USDC job</caption>
            <thead><tr data-reveal=""><th scope="col">Outcome</th><th scope="col"><i className="key" />Freelancer</th><th scope="col"><i className="key blue" />Client</th><th scope="col"><i className="key yellow" />Vaultix</th></tr></thead>
            <tbody>
              {PAYOUTS.map(([outcome, ...amounts]) => (
                <tr key={outcome} data-reveal=""><th scope="row">{outcome}<span className="split-bar" aria-hidden="true">{amounts.map((n, i) => n > 0 ? <i key={i} style={{ flexGrow: n }} /> : <i key={i} hidden />)}</span></th>{amounts.map((n, i) => <td key={i} className={n ? "" : "zero"}>{n.toLocaleString("en-US")}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <p data-reveal="">The 5% fee only applies to what the freelancer is paid. Refunds and arbiter decisions are free.</p>
        </div>
      </section>

      <section className="block" id="rate">
        <h2 data-reveal=""><Headline light="Rates move." bold="Yours can stay." /></h2>
        <p className="after-title" data-reveal="">The escrow makes sure you get paid when the job is done. But a job can take weeks, and by then your USDC may be worth less rupiah. So you can lock the rate while you work, and use it when the escrow pays you.</p>
        <div data-reveal=""><RateChart /></div>
        <dl className="rules">
          {OPTION_RULES.map(([title, text]) => <div key={title} data-reveal=""><dt>{title}</dt><dd>{text}</dd></div>)}
        </dl>
        <div className="payouts rates">
          <table>
            <caption data-reveal="">What the 950 USDC from a finished job is worth, with a rate locked at Rp16,000</caption>
            <thead><tr data-reveal=""><th scope="col">Rate when the job is done</th><th scope="col">No option</th><th scope="col">With option</th><th scope="col">Best move</th></tr></thead>
            <tbody>
              {RATES.map(([market, without, withOption, move]) => (
                <tr key={market} data-reveal=""><th scope="row">{market}</th><td className="zero">{without}</td><td>{withOption}</td><td className="move">{move}</td></tr>
              ))}
            </tbody>
          </table>
          <p data-reveal="">The premium is not deducted here. The contract never reads a market rate, because the freelancer decides.</p>
        </div>
      </section>

      <section className="block" id="simulation">
        <h2 data-reveal=""><Headline light="Watch a deal" bold="before you try one" /></h2>
        <div data-reveal=""><Simulation /></div>
      </section>

      <Contracts />

      <section className="block split build" id="build">
        <div className="copy">
          <h2 data-reveal=""><Headline light="Build on" bold="the same rules" /></h2>
          <p data-reveal="">Read orders and send transactions with the TypeScript SDK, or let an AI assistant look things up through the MCP server. The assistant can prepare a transaction, but only your wallet can sign it.</p>
          <p className="links" data-reveal="">
            <Link href="/docs" className="cta solid">Read the docs</Link>
            <Link href="/docs/sdk" className="cta">SDK</Link>
            <Link href="/docs/mcp" className="cta">MCP server</Link>
          </p>
        </div>
        <div data-reveal=""><Terminal /></div>
      </section>

      <section className="finish">
        <p className="tagline-static" data-reveal=""><Headline light="Now play" bold="every side." /></p>
        <div className="finish-row">
          <Link href="/app" className="cta solid">Order now</Link>
          <Link href="/demo" className="cta">Try the Demo</Link>
          <span className="cta-line" />
          <span className="count" aria-hidden="true">Demo</span>
        </div>
      </section>

      <footer className="foot">
        <span>Vaultix is a portfolio project. <Link href="/docs">Docs</Link></span>
        <span>It uses test tokens only, and the contracts have not been audited.</span>
      </footer>
    </main>
  );
}
