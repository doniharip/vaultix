import Link from "next/link";
import { docsMeta, Intro, Path, Table } from "@/components/docs";

export const metadata = docsMeta("Orders", "Every status of an order, who can act and how long they have.");

export default function Page() {
  return (
    <>
      <Intro title="Orders">An order holds the full price from the moment the client deposits it until the job is settled. Every time limit is written in the contract.</Intro>

      <h2>How an order can go</h2>
      <Path label="The client accepts, or does not answer for 48 hours" steps={["Created", "Active", "Submitted"]} end="Completed" />
      <Path label="Nothing is delivered in time, or the freelancer gives up" steps={["Created", "Active"]} end="Refunded" />
      <Path label="The client rejects, and both sides agree on a split" steps={["Created", "Active", "Submitted", "Disputed"]} end="Settled" />
      <Path label="The client rejects, and the arbiter has to decide" steps={["Created", "Active", "Submitted", "Disputed"]} end="Resolved" />
      <Path label="The freelancer withdraws the order before the deposit" steps={["Created"]} end="Cancelled" />

      <h2>Who can do what</h2>
      <Table head={["Status", "Who", "Action", "Until"]} rows={[
        ["Created", "Client", "Deposit the full price", "48 hours after the order is made"],
        ["Created", "Freelancer", "Cancel", "No limit"],
        ["Active", "Freelancer", "Mark the work as delivered, or ask for more time", "The deadline"],
        ["Active", "Client", "Move the deadline", "48 hours after the deadline"],
        ["Active", "Client", "Take a full refund", "Starts after the deadline"],
        ["Active", "Anyone", "Send the refund to the client", "Starts 48 hours after the deadline"],
        ["Submitted", "Client", "Reject and open a dispute", "48 hours after delivery"],
        ["Submitted", "Anyone", "Pay the freelancer", "Starts 48 hours after delivery"],
        ["Active, Submitted", "Client", "Accept, pay and rate", "No limit"],
        ["Active, Submitted, Disputed", "Freelancer", "Give up and refund the client", "No limit"],
        ["Ended", "Client", "Rate, if they have not yet", "14 days after the end"],
      ]} />
      <p>“Anyone” means that no one can block it. The money still only goes to the freelancer or the client. Vaultix can run a keeper that sends these transactions, so nobody has to remember them.</p>

      <h2>Limits</h2>
      <Table head={["Setting", "Value"]} rows={[
        ["Price", "At least 1 USDC"],
        ["Time to finish", "1 hour to 90 days. It starts at the deposit"],
        ["Rating", "1 to 5 stars"],
      ]} />

      <h2>The agreement</h2>
      <p>The work, notes, price and time are saved as one text on the server. The order holds the hash of that text. When the client deposits, they send the hash again, so an agreement cannot be changed after the client has read it.</p>
      <p>When a client rejects the work, read what happens next in <Link href="/docs/disputes">Disputes</Link>.</p>
    </>
  );
}
