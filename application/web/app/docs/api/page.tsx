import Link from "next/link";
import { Code, docsMeta, Intro, Table } from "@/components/docs";
import { SITE } from "@/lib/docs";

export const metadata = docsMeta("API", "The HTTP API for profiles, agreements and evidence.");

const c = (path: string) => <code key={path}>{path}</code>;

export default function Page() {
  return (
    <>
      <Intro title="API">The API has what is not on the blockchain: profiles, agreements, evidence and reviews. It also has a copy of all orders, so pages load fast.</Intro>

      <h2>Without an account</h2>
      <Code label="Terminal">{`curl "${SITE}/api/freelancers?category=Design"`}</Code>
      <Table head={["Request", "Answer"]} rows={[
        [c("GET /api/config"), "Contracts, fee, arbiter, categories and market rate"],
        [c("GET /api/freelancers"), "All public profiles, best rating first"],
        [c("GET /api/freelancers/:wallet"), "One profile with its reviews"],
        [c("GET /api/rate"), "Market rate in rupiah for 1 USDC"],
        [c("GET /api/status"), "The last block that was copied from the blockchain"],
      ]} />
      <p>The categories are Design, Web development, Writing, Video editing and Marketing.</p>

      <h2>Sign in</h2>
      <p>You sign in with a wallet, using Sign-In with Ethereum. Ask for a nonce, sign the message, and send both back. The session is a cookie that lasts 24 hours. The <Link href="/docs/sdk">SDK</Link> does this with <code>signIn</code>.</p>
      <Table head={["Request", "Body"]} rows={[
        [c("POST /api/auth/nonce"), "Empty"],
        [c("POST /api/auth/verify"), <code key="b">{"{ message, signature }"}</code>],
        [c("POST /api/auth/logout"), "Empty"],
      ]} />

      <h2>With an account</h2>
      <Table head={["Request", "What it does"]} rows={[
        [c("GET /api/me"), "Your profile"],
        [c("PATCH /api/me"), "Saves your profile"],
        [c("POST /api/agreements"), "Saves an agreement and returns its hash"],
        [c("GET /api/orders"), "Your orders, and agreements that are not on the blockchain yet"],
        [c("GET /api/orders/:id"), "One order with its agreement and history"],
        [c("POST /api/orders/:id/evidence"), "Adds a text or an image"],
        [c("POST /api/orders/:id/review"), "Adds a text to your rating"],
        [c("GET /api/options"), "Requests that a seller can accept"],
      ]} />

      <h2>Good to know</h2>
      <ul>
        <li>Amounts are text in the smallest unit: <code>&quot;1000000&quot;</code> is 1 USDC.</li>
        <li>Errors look like <code>{'{ "error": "Order not found" }'}</code> with a matching status code.</li>
        <li>Requests are limited for each visitor. Status 429 means that you have to wait.</li>
        <li>Other websites cannot call the API from a browser. Use it from a server.</li>
        <li>A new transaction can take a few seconds to show up. Compare its block with <code>/api/status</code>.</li>
      </ul>
    </>
  );
}
