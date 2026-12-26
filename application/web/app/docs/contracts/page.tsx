import { Code, docsMeta, Intro, Table } from "@/components/docs";
import { BASE_SEPOLIA } from "../../../../sdk/src/deployments.ts";

export const metadata = docsMeta("Contracts", "Addresses, functions and errors of the Vaultix contracts.");

const link = (address: string) => <a href={`https://sepolia.basescan.org/address/${address}#code`} target="_blank" rel="noreferrer"><code>{address}</code></a>;
const code = (...names: string[]) => names.map((n) => <code key={n}>{n}</code>);

export default function Page() {
  return (
    <>
      <Intro title="Contracts">Two contracts hold the money: one for payments and one for rate options. They cannot be upgraded, so the rules of an order do not change.</Intro>

      <h2>Addresses on Base Sepolia</h2>
      <Table head={["Contract", "Address"]} rows={[
        ["VaultixEscrow", link(BASE_SEPOLIA.escrow)],
        ["VaultixOptions", link(BASE_SEPOLIA.options)],
        ["MockUSDC, 6 decimals", link(BASE_SEPOLIA.token)],
        ["MockIDR, 2 decimals", link(BASE_SEPOLIA.rupiah)],
      ]} />
      <p>The chain id is {BASE_SEPOLIA.chainId}. The source code of all four is verified on BaseScan.</p>

      <h2>VaultixEscrow</h2>
      <Code label="Solidity">{`
createOrder(address client, uint128 price, uint64 duration, bytes32 termsHash) returns (uint256 id)
cancelOrder(uint256 id)
fundOrder(uint256 id, bytes32 termsHash)

requestExtension(uint256 id, uint64 newDeadline)
extendDeadline(uint256 id, uint64 newDeadline)

submitWork(uint256 id, bytes32 proofHash)
confirmCompletion(uint256 id, uint8 stars)
claimAfterReview(uint256 id)
claimRefund(uint256 id)
refundClient(uint256 id)
rateOrder(uint256 id, uint8 stars)

rejectWork(uint256 id, bytes32 evidenceHash)
proposeSettlement(uint256 id, uint128 priceToFreelancer)
acceptSettlement(uint256 id, uint128 priceToFreelancer)
resolveDispute(uint256 id, uint128 priceToFreelancer, bytes32 reasonHash)
resolveByTimeout(uint256 id)

getOrder(uint256 id)
getSettlement(uint256 id)
`}</Code>
      <p>Before <code>fundOrder</code>, the client has to approve the price for the escrow. Prices use the 6 decimals of USDC and times are in seconds.</p>

      <h2>VaultixOptions</h2>
      <Code label="Solidity">{`
requestOption(uint256 id, uint128 strike, uint128 premium, uint64 expiry)
cancelRequest(uint256 id)
acceptOption(uint256 id, uint128 strike, uint128 premium, uint64 expiry)
exercise(uint256 id, uint128 usdcAmount)
release(uint256 id)
releaseExcess(uint256 id)

requestExpiry(uint256 id, uint64 newExpiry, uint128 extraPremium)
cancelExpiry(uint256 id)
acceptExpiry(uint256 id, uint64 newExpiry, uint128 extraPremium)

getOption(uint256 id)
maxDeadline(uint256 id)
`}</Code>
      <p>The id is the id of the order. The <code>strike</code> is in whole rupiah for 1 USDC.</p>

      <h2>What the owner can do</h2>
      <ul>
        <li>Change the fee for new orders, up to 10%.</li>
        <li>Change the arbiter and the wallet that receives the fees.</li>
        <li>Pause new orders, deposits and options. Payments, refunds, disputes and swaps keep working.</li>
      </ul>
      <p>The owner cannot take a payment or change an order.</p>

      <h2>Common errors</h2>
      <Table head={["Error", "Meaning"]} rows={[
        [code("Unauthorized"), "This wallet may not do that"],
        [code("InvalidStatus"), "The order or option is not in the right state. The current state is included"],
        [code("TooEarly"), "The other side still has time"],
        [code("TooLate"), "The time limit has passed"],
        [code("InvalidTerms"), "The hash does not match the order, or this freelancer used it before"],
        [code("SettlementMismatch"), "The other side has no proposal with this amount"],
        [code("OfferMismatch"), "The numbers do not match the request"],
        [code("DeadlineBeyondOption"), "The new deadline is too close to the end of the option"],
      ]} />
    </>
  );
}
