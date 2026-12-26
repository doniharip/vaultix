import type { Chain } from "./chain.ts";
import { notification } from "./notification.ts";
import type { Store } from "./store.ts";
import type { ChainEvent, Option, Order } from "./types.ts";

/** Jumlah blok per permintaan. Tiap RPC punya batas sendiri, jadi angkanya mengecil setiap kali permintaan ditolak. */
const MAX_CHUNK = 10_000n;
const MIN_CHUNK = 100n;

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

interface Options {
  startBlock: bigint;
  confirmations: bigint;
  local: boolean;
}

/** Menyalin event kontrak ke penyimpanan. Aman diulang karena setiap event punya kunci unik. */
export class Indexer {
  private running = false;
  private chunk = MAX_CHUNK;
  private chain: Chain;
  private store: Store;
  private options: Options;

  constructor(chain: Chain, store: Store, options: Options) {
    this.chain = chain;
    this.store = store;
    this.options = options;
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const head = (await this.chain.head()) - this.options.confirmations;
      const cursor = await this.store.getCursor();
      let previous = cursor ? cursor.block : null;
      let from = cursor ? cursor.block + 1n : this.options.startBlock;
      if (cursor) {
        const hash = await this.chain.blockHash(cursor.block);
        // Node publik bisa sesaat tertinggal. Hanya blockchain lokal yang benar-benar bisa mundur.
        if (!hash && !this.options.local) return;
        if (hash !== cursor.hash) {
          await this.store.resetChain();
          previous = null;
          from = this.options.startBlock;
        }
      }
      while (from <= head) {
        const to = from + this.chunk - 1n < head ? from + this.chunk - 1n : head;
        try {
          if (!(await this.process(from, to, previous))) return; // salinan backend lain sudah lebih dulu
        } catch (error) {
          if (to - from < MIN_CHUNK) throw error;
          this.chunk = (to - from + 1n) / 2n;
          continue;
        }
        previous = to;
        from = to + 1n;
      }
    } finally {
      this.running = false;
    }
  }

  private async process(from: bigint, to: bigint, previous: bigint | null) {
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
    // Dibaca di blok terbaru, karena node publik tidak menyimpan keadaan blok lama.
    const orders = await Promise.all(ids.map((id) => this.chain.order(id)));
    const optionIds = [...new Set(events.filter((e) => OPTION_EVENTS.has(e.name)).map((e) => e.orderId))];
    const options = await Promise.all(optionIds.map((id) => this.chain.option(id)));
    const byId = new Map(orders.map((o) => [o.id, o]));
    const optionById = new Map(options.map((o) => [o.id, o]));
    const hash = await this.chain.blockHash(to);
    if (!hash) throw new Error(`Block ${to} is not available yet`);
    // Notifikasi lebih dulu dan aman diulang, jadi tidak ada yang hilang jika backend mati di antara keduanya.
    for (const event of events) await this.notify(event, byId.get(event.orderId)!, optionById.get(event.orderId));
    return this.store.applyBlocks(orders, options, events, { block: to, hash }, previous);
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
