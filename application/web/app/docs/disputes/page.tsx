import { docsMeta, Intro, Table } from "@/components/docs";

export const metadata = docsMeta("Disputes", "How rejected work is settled between both sides or by the arbiter.");

export default function Page() {
  return (
    <>
      <Intro title="Disputes">A dispute starts when the client rejects delivered work. The payment stays locked until both sides agree or the arbiter decides.</Intro>

      <h2>Step by step</h2>
      <ol>
        <li><strong>Reject.</strong> The client rejects within 48 hours after delivery and can add evidence.</li>
        <li><strong>Negotiate.</strong> Both sides can propose a split at any time during the dispute. A new proposal replaces the last one, and only the other side can accept it.</li>
        <li><strong>Arbiter.</strong> If there is no agreement after 48 hours, the arbiter has 7 days to read the agreement and evidence and divide the payment. They have to give a reason.</li>
        <li><strong>No answer.</strong> If the arbiter does not decide in time, anyone can make the contract split the payment in half.</li>
      </ol>
      <p>Until it ends, the freelancer can also give up and refund the client.</p>

      <h2>Who receives what</h2>
      <p>For a job of 1,000 USDC:</p>
      <Table head={["Outcome", "Freelancer", "Client", "Vaultix"]} rows={[
        ["Work accepted", "950", "0", "50"],
        ["Both agree on 60%", "570", "400", "30"],
        ["Arbiter gives 60%", "600", "400", "0"],
        ["Arbiter does not answer", "500", "500", "0"],
        ["Refund", "0", "1,000", "0"],
      ]} />
      <p>Vaultix takes no fee when the arbiter decides. The arbiter belongs to the platform, so a fee would give them a reason to prefer the freelancer.</p>

      <h2>Evidence</h2>
      <p>Each side can add up to 10 pieces: a text, or a PNG, JPEG or WebP image of up to 4 MB. The hash of the evidence that you send with a delivery or a rejection is saved on the blockchain, which shows later that it was not changed. Only the two sides and the arbiter can open it.</p>
    </>
  );
}
