import Link from "next/link";
import { Code, docsMeta, Intro, Table } from "@/components/docs";
import { SDK_PACKAGE, SITE } from "@/lib/docs";

export const metadata = docsMeta("SDK", "Read orders and send transactions with the Vaultix TypeScript SDK.");

export default function Page() {
  return (
    <>
      <Intro title="SDK">The TypeScript SDK reads orders, calculates payouts and sends transactions with your own wallet. It uses viem and works in Node.js and in the browser.</Intro>

      <h2>Install</h2>
      <Code label="Terminal">{`npm install viem ${SDK_PACKAGE}`}</Code>
      <p>The SDK is not on npm yet, so it installs from this website. The source is in <a href="https://github.com/doniharip/vaultix/tree/main/application/sdk" target="_blank" rel="noreferrer">application/sdk</a>.</p>

      <h2>Read an order</h2>
      <p>Reading needs no wallet and no account. Without settings, the SDK uses the contracts on Base Sepolia.</p>
      <Code label="read.ts">{`
import { formatUsdc, Vaultix } from "vaultix-sdk";

const vaultix = new Vaultix();
const order = await vaultix.getOrder(1);

if (order) {
  console.log(order.status, formatUsdc(order.price));
  // What each side can do right now, and until when
  console.log(await vaultix.getNextSteps(order));
}
`}</Code>
      <p>The default RPC is public and can be slow. Pass your own with <code>new Vaultix({"{ rpcUrl }"})</code>.</p>

      <h2>Calculate a payout</h2>
      <Code label="payout.ts">{`
import { compareRate, formatRupiah, formatUsdc, parseUsdc, payout } from "vaultix-sdk";

const result = payout({
  price: parseUsdc("1,000"),
  outcome: "settled",
  toFreelancer: parseUsdc("600"),
});
console.log(formatUsdc(result.freelancer)); // 570 USDC

const rate = compareRate({ usdc: parseUsdc("950"), strike: 16_000n, market: 15_000n });
console.log(formatRupiah(rate.withOption), rate.bestMove); // Rp15,200,000 swap
`}</Code>

      <h2>Send a transaction</h2>
      <p><code>execute</code> first checks if the contract would accept the call. If tokens are needed, it approves exactly that amount. Then it waits until the transaction is confirmed.</p>
      <Code label="fund.ts">{`
import { createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { Vaultix, VaultixError } from "vaultix-sdk";

const wallet = createWalletClient({
  account: privateKeyToAccount(process.env.PRIVATE_KEY as Hex),
  chain: baseSepolia,
  transport: http(),
});
const vaultix = new Vaultix({ wallet });

const order = await vaultix.getOrder(4);
if (!order) throw new Error("Order not found");

try {
  // Read the agreement first: this deposits the full price
  const hash = await vaultix.execute("fundOrder", [4n, order.termsHash]);
  console.log(hash);
} catch (error) {
  if (error instanceof VaultixError) console.log(error.code); // For example "TooLate"
  else throw error;
}
`}</Code>
      <p>Only use a test wallet, and keep its key out of your code. In a browser, use <code>custom(window.ethereum)</code> as the transport instead of a key.</p>

      <h2>Make an order</h2>
      <p>The text of an agreement is stored on the website. Sign in with a wallet that has a freelancer profile. The client needs a profile too.</p>
      <Code label="order.ts">{`
import { parseUsdc, VaultixApi } from "vaultix-sdk";
// "vaultix" and "wallet" are the ones from the example above

const api = new VaultixApi("${SITE}");
await api.signIn(wallet);

const client = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const price = parseUsdc("250");
const duration = 7 * 24 * 60 * 60;

const agreement = await api.createAgreement({
  client, price, duration,
  category: "Design",
  deliverable: "Logo in SVG and PNG",
});
const hash = await vaultix.execute("createOrder", [client, price, BigInt(duration), agreement.termsHash]);
console.log(await vaultix.getCreatedOrderId(hash));
`}</Code>
      <p><code>VaultixApi</code> is for servers and scripts. A browser on another website cannot use it.</p>

      <h2>Reference</h2>
      <Table head={["Function", "What it does"]} rows={[
        [<code key="c">getProtocol()</code>, "Fee, arbiter, time to negotiate, number of orders"],
        [<code key="c">getOrder(id)</code>, "One order, or null"],
        [<code key="c">listOrders(wallet)</code>, "Orders of a wallet among the last 100 of the contract"],
        [<code key="c">getOption(id)</code>, "The rate option of an order, or null"],
        [<code key="c">getSettlement(id)</code>, "The last proposal in a dispute, or null"],
        [<code key="c">getNextSteps(order)</code>, "What each side can do now"],
        [<code key="c">prepare(action, args)</code>, "An unsigned transaction for any wallet"],
        [<code key="c">simulate(action, args, from)</code>, "Checks if a call would work"],
        [<code key="c">execute(action, args)</code>, "Approves, sends and waits"],
        [<code key="c">hashTerms(termsJson)</code>, "The hash of an agreement, to compare it with an order"],
      ]} />
      <p>An <code>action</code> is the name of a function in <Link href="/docs/contracts">Contracts</Link>. The arguments are typed.</p>
    </>
  );
}
