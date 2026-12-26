import Link from "next/link";
import { docsMeta, Intro, Table } from "@/components/docs";

export const metadata = docsMeta("Introduction", "What Vaultix does and how to try it on the Base Sepolia testnet.");

export default function Page() {
  return (
    <>
      <Intro title="Introduction">Vaultix is an escrow for Indonesian freelancers who are paid in USDC. It can also lock the rupiah rate, so a job is worth the same when it is paid as when it was agreed.</Intro>
      <p>Everything runs on Base Sepolia, a test network. The USDC and rupiah are mock tokens without value, and the contracts have not been audited. Do not send real money to them.</p>

      <h2>The people</h2>
      <Table head={["Role", "What they do"]} rows={[
        ["Freelancer", "Makes the order, delivers the work and receives the payment."],
        ["Client", "Checks the agreement, deposits the full price and accepts or rejects the work."],
        ["Option seller", "Locks rupiah for a freelancer and receives a premium for it."],
        ["Arbiter", "Divides the payment when both sides cannot agree. The arbiter cannot take the money or join an order."],
      ]} />

      <h2>Try it</h2>
      <p>The <Link href="/demo">demo</Link> is a simulation in your browser. It needs no wallet. To use the real contracts:</p>
      <ol>
        <li>Install MetaMask and get a little test ETH on Base Sepolia from a public faucet. It pays for the transactions.</li>
        <li>Open the <Link href="/app">app</Link>, connect your wallet and sign the free message.</li>
        <li>Save a profile, and take free test USDC and rupiah in the app.</li>
        <li>Use a second wallet for the other side. The client needs a profile too, before the freelancer can make an order for them.</li>
      </ol>

      <h2>What an order costs</h2>
      <p>Vaultix takes 5% of what the freelancer earns. A refund is free, and so is a decision of the arbiter. The fee of an order is fixed when the order is made, and the contract never allows more than 10%.</p>

      <h2>What to know first</h2>
      <ul>
        <li><strong>The arbiter is one person.</strong> They can only divide the payment between the two sides, but you have to trust their decision.</li>
        <li><strong>Payments cannot be undone.</strong> Accepting work pays the freelancer at once.</li>
        <li><strong>Agreements are stored on the server.</strong> The blockchain only has a hash of them. Only the two sides can read one, and the arbiter when there is a dispute.</li>
        <li><strong>An option can end during a long dispute.</strong> Choose an end date that leaves enough time.</li>
      </ul>
    </>
  );
}
