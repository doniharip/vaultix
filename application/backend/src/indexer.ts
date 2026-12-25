import type { Chain } from "./chain.ts";
import { notification } from "./notification.ts";
import type { Store } from "./store.ts";
import type { ChainEvent, Option, Order } from "./types.ts";

const CHUNK = 2_000n;

const CLOSED_TEXT: Partial<Record<Order["status"], string>> = {
  Completed: "is complete and the freelancer has been paid",
  Refunded: "was refunded to the client in full",
  Settled: "was settled by both sides",
  Resolved: "was closed through arbitration",
};

const OPTION_EVENTS = new Set([
  "OptionRequested",
  "OptionCancelled",
  "OptionAccepted",
  "OptionExercised",
  "OptionReleased",
  "ExcessReleased",
  "ExpiryRequested",
  "ExpiryRequestCancelled",
  "ExpiryExtended",
]);

/** Menyalin event kontrak ke penyimpanan. Aman diulang karena setiap event punya kunci unik. */
export class Indexer {
  private running = false;
  private chain: Chain;
  private store: Store;
  private options: { startBlock: bigint; confirmations: bigint };

  constructor(chain: Chain, store: Store, options: { startBlock: bigint; confirmations: bigint }) {
    this.chain = chain;
    this.store = store;
    this.options = options;
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const head = (await this.chain.head()) - this.options.confirmations;
      let from = (await this.store.getNextBlock()) ?? this.options.startBlock;
      if (from > head + 1n + this.options.confirmations) {
        // Blockchain lokal dimulai ulang, jadi salinan lama tidak berlaku lagi.
        await this.store.resetChain();
        from = this.options.startBlock;
      }
      while (from <= head) {
        const to = from + CHUNK - 1n < head ? from + CHUNK - 1n : head;
        await this.process(from, to);
        from = to + 1n;
      }
    } finally {
      this.running = false;
    }
  }

  private async process(from: bigint, to: bigint) {
    const logs = await this.chain.events(from, to);
    const events: ChainEvent[] = [];
    for (const log of logs) {
      const args = log.args as Record<string, unknown>;
      if (typeof args.id !== "bigint") continue; // event konfigurasi owner
      events.push({
        key: `${log.transactionHash}:${log.logIndex}`,
        orderId: Number(args.id),
        name: log.eventName,
        args,
        txHash: log.transactionHash,
        block: log.blockNumber,
      });
    }
    const ids = [...new Set(events.map((e) => e.orderId))];
    const orders = await Promise.all(ids.map((id) => this.chain.order(id, to)));
    const optionIds = [...new Set(events.filter((e) => OPTION_EVENTS.has(e.name)).map((e) => e.orderId))];
    const options = await Promise.all(optionIds.map((id) => this.chain.option(id, to)));
    const byId = new Map(orders.map((o) => [o.id, o]));
    const optionById = new Map(options.map((o) => [o.id, o]));
    const fresh = await this.store.applyBlocks(orders, options, events, to + 1n);
    for (const event of fresh) await this.notify(event, byId.get(event.orderId)!, optionById.get(event.orderId));
  }

  private async notify(event: ChainEvent, order: Order, option?: Option) {
    const both = [order.freelancer, order.client];
    const other = (actor: unknown) => both.filter((w) => w !== actor);
    const n = `Order #${order.id}`;
    const seller = option && option.status !== "Requested" && option.status !== "Cancelled" ? [option.seller] : [];
    const messages: Record<string, [Order["freelancer"][], string]> = {
      OrderCreated: [[order.client], `${n} is waiting for you to accept and deposit.`],
      OrderCancelled: [[order.client], `${n} was cancelled by the freelancer.`],
      OrderFunded: [[order.freelancer], `${n} has been funded. The deadline is now counting.`],
      DeadlineExtended: [[order.freelancer], `The client extended the deadline of ${n}.`],
      ExtensionRequested: [[order.client], `The freelancer asks for more time on ${n}.`],
      WorkSubmitted: [[order.client], `${n} was delivered. Accept or reject it within 48 hours.`],
      WorkRejected: [[order.freelancer], `The client rejected the work of ${n}. Revise it or agree on a split.`],
      SettlementProposed: [other(event.args.proposer), `There is a new settlement proposal for ${n}.`],
      OrderClosed: [both, `${n} ${CLOSED_TEXT[order.status] ?? "was closed"}.`],
      OptionAccepted: [[order.freelancer], `Your rate for ${n} is locked.`],
      OptionExercised: [seller, `The freelancer used the option for ${n}. You received their USDC.`],
      OptionReleased: [seller, `The option for ${n} ended and your rupiah was returned.`],
      ExcessReleased: [seller, `Part of your rupiah for ${n} was returned early.`],
      ExpiryRequested: [seller, `The freelancer wants to extend the option for ${n}.`],
      ExpiryExtended: [[order.freelancer], `The option for ${n} was extended.`],
      OrderRated: [[order.freelancer], `You received ${event.args.stars} ${event.args.stars === 1 ? "star" : "stars"} for ${n}.`],
    };
    const message = messages[event.name];
    if (!message) return;
    for (const wallet of message[0]) {
      await this.store.addNotification(notification(event.key, wallet, order.id, message[1]));
    }
  }
}
