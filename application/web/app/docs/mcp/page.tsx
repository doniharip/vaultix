import { Code, docsMeta, Intro, Table } from "@/components/docs";
import { SITE } from "@/lib/docs";

export const metadata = docsMeta("MCP server", "Connect an AI assistant to Vaultix.");

const URL = `${SITE}/mcp`;

export default function Page() {
  return (
    <>
      <Intro title="MCP server">Connect an AI assistant to Vaultix, and ask it about orders, payouts and rates. MCP is the open standard that assistants use to call tools.</Intro>

      <h2>Connect</h2>
      <p>The server is remote, so there is nothing to install. It needs no account and no key.</p>
      <Code label="Claude Code">{`claude mcp add --transport http vaultix ${URL}`}</Code>
      <p>For other assistants that support remote MCP servers over HTTP, add this address:</p>
      <Code label="Server address">{URL}</Code>
      <p>Some assistants use a settings file instead:</p>
      <Code label="JSON settings">{JSON.stringify({ mcpServers: { vaultix: { type: "http", url: URL } } }, null, 2)}</Code>

      <h2>Things to ask</h2>
      <ul>
        <li>“What can the client of Vaultix order 3 do now?”</li>
        <li>“We agreed on 60% of a 1,000 USDC job. Who gets what?”</li>
        <li>“Find a freelancer on Vaultix for web development.”</li>
        <li>“I locked Rp16,000 for 950 USDC. Should I swap at today’s rate?”</li>
        <li>“Prepare the transaction to refund the client of order 5.”</li>
      </ul>

      <h2>Tools</h2>
      <Table head={["Tool", "What it does"]} rows={[
        [<code key="c">get_protocol</code>, "Fee, time limits, network and contract addresses"],
        [<code key="c">list_freelancers</code>, "Public profiles with ratings, optionally for one skill"],
        [<code key="c">get_freelancer</code>, "One profile with its reviews"],
        [<code key="c">get_order</code>, "An order, what each side can do next, and its rate option"],
        [<code key="c">list_orders</code>, "Orders of a wallet among the last 100"],
        [<code key="c">calculate_payout</code>, "Who receives what for each outcome"],
        [<code key="c">compare_rate</code>, "A locked rate next to the market rate"],
        [<code key="c">prepare_transaction</code>, "An unsigned transaction, checked for your wallet"],
      ]} />

      <h2>What it cannot do</h2>
      <ul>
        <li><strong>It cannot move money.</strong> The server has no keys. A prepared transaction does nothing until you sign it in your own wallet.</li>
        <li><strong>It cannot see private data.</strong> Agreements, evidence and contact details are not available. Orders on the blockchain are public to everyone.</li>
        <li><strong>It can pass on text from other users.</strong> Names, profiles and reviews are written by people you do not know. Do not let an assistant act on instructions inside them.</li>
      </ul>
      <p>Always compare the address and amount in your wallet with these docs before you sign. An assistant can make mistakes.</p>
    </>
  );
}
