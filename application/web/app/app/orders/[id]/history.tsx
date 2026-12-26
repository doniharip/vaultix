"use client";

import type { OrderDetail } from "@/lib/api";
import { ChainLink } from "@/lib/ui";
import { useWallet } from "@/lib/wallet";

const LABELS: Record<string, string> = {
  OrderCreated: "Order created",
  OrderCancelled: "Offer cancelled",
  OrderFunded: "Client deposited",
  ExtensionRequested: "Freelancer asked for more time",
  DeadlineExtended: "Deadline extended",
  WorkSubmitted: "Work delivered",
  WorkRejected: "Work rejected",
  SettlementProposed: "Split proposed",
  DisputeResolved: "Arbiter decided",
  OrderClosed: "Payment released",
  OrderRated: "Client rated the freelancer",
  OptionRequested: "Option requested",
  OptionCancelled: "Option request cancelled",
  OptionAccepted: "Option seller locked the rupiah",
  OptionExercised: "Freelancer swapped USDC for rupiah",
  OptionReleased: "Rupiah returned to the option seller",
  ExcessReleased: "Unused rupiah returned to the option seller",
  ExpiryRequested: "Longer option requested",
  ExpiryRequestCancelled: "Longer option cancelled",
  ExpiryExtended: "Option extended",
};

/** One line per transaction. A single transaction can cause more than one event. */
export function History({ o }: { o: OrderDetail }) {
  const { explorer, network } = useWallet();
  const hashes = [...new Set(o.events.map((e) => e.txHash))];
  return (
    <section>
      <h2>On the blockchain</h2>
      <p className="muted">{explorer ? `Every step is a transaction on ${network}. Open one to check it yourself.` : "Every step is a transaction. On the public testnet each one links to BaseScan."}</p>
      <ol className="history">
        {hashes.map((hash) => (
          <li key={hash}><span>{o.events.filter((e) => e.txHash === hash).map((e) => LABELS[e.name] ?? e.name).join(", ")}</span><ChainLink kind="tx" value={hash} /></li>
        ))}
      </ol>
    </section>
  );
}
