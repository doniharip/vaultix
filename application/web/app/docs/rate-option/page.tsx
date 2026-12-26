import { docsMeta, Intro, Table } from "@/components/docs";

export const metadata = docsMeta("Rate option", "How a freelancer locks the rupiah rate for a job.");

export default function Page() {
  return (
    <>
      <Intro title="Rate option">A freelancer can pay a small premium for the right to swap the USDC of a job at a fixed rupiah rate. It is a right and not a duty, so a better market rate is still theirs.</Intro>

      <h2>Step by step</h2>
      <ol>
        <li><strong>Request.</strong> While the order is active, the freelancer chooses a rate, a premium and an end date. The premium is deposited, and comes back in full if they cancel before a seller accepts.</li>
        <li><strong>Accept.</strong> A seller locks all the rupiah for the swap and receives the premium at once.</li>
        <li><strong>Swap or not.</strong> After the order ends, the freelancer can swap up to the USDC they were paid. The USDC goes to the seller and the rupiah to the freelancer. This works once, before the end date.</li>
        <li><strong>End.</strong> If the freelancer does not swap, anyone can send the rupiah back to the seller after the end date.</li>
      </ol>

      <h2>Example</h2>
      <p>A job pays 950 USDC after the fee, with a locked rate of Rp16,000. The premium is not deducted here.</p>
      <Table head={["Market rate", "Without option", "With option", "Best move"]} rows={[
        ["Rp15,000", "Rp14,250,000", "Rp15,200,000", "Swap at the locked rate"],
        ["Rp16,000", "Rp15,200,000", "Rp15,200,000", "Both give the same"],
        ["Rp17,000", "Rp16,150,000", "Rp16,150,000", "Sell at the market"],
      ]} />
      <p>The contract never reads the market rate. The freelancer decides, so there is no price feed that can fail or be manipulated. The rate in the app is only shown for information.</p>

      <h2>When the order ends in another way</h2>
      <Table head={["The freelancer receives", "What happens to the rupiah"]} rows={[
        ["Nothing", "All of it can go back to the seller at once. The seller keeps the premium"],
        ["A part", "The part that is no longer needed can go back to the seller at once"],
        ["Everything", "It stays locked until the swap or the end date"],
      ]} />

      <h2>Limits</h2>
      <Table head={["Setting", "Value"]} rows={[
        ["End date", "At least 3 days after the deadline, and at most 120 days from now"],
        ["Amount", "Always the price minus the fee"],
        ["Seller", "Not the client, the freelancer or the arbiter"],
        ["New deadline", "The client cannot move it past 3 days before the option ends"],
      ]} />
      <p>If the job takes longer, the freelancer can ask the seller for a later end date and offer an extra premium. This is only possible while the order is active.</p>
    </>
  );
}
