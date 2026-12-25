import { createWalletClient, http, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { escrowAbi, optionsAbi } from "./abi.ts";
import { defineAppChain, type Chain } from "./chain.ts";
import type { Config } from "./config.ts";
import { notification } from "./notification.ts";
import type { Store } from "./store.ts";
import type { Option, Order } from "./types.ts";

const HOUR = 3_600;
const LATE_WINDOW = 48 * HOUR;
const ARBITER_WINDOW = 7 * 24 * HOUR;

/** Fungsi batas waktu yang boleh dipanggil siapa pun untuk order ini, jika ada. */
export function dueAction(order: Order, now: number, negotiationWindow: number) {
  if (order.status === "Submitted" && now > order.reviewDeadline) return "claimAfterReview" as const;
  if (order.status === "Active" && now > order.deadline + LATE_WINDOW) return "claimRefund" as const;
  if (order.status === "Disputed" && now > order.disputedAt + negotiationWindow + ARBITER_WINDOW)
    return "resolveByTimeout" as const;
  return undefined;
}

const isFinal = (order: Order) => ["Completed", "Refunded", "Settled", "Resolved"].includes(order.status);

/** Rupiah penjual yang sudah pasti tidak bisa dipakai freelancer. */
export function dueOption(option: Option, order: Order, now: number) {
  if (option.status !== "Active") return undefined;
  if (now > option.expiry || (isFinal(order) && order.paidToFreelancer === 0n)) return "release" as const;
  if (isFinal(order) && order.paidToFreelancer < option.notional) return "releaseExcess" as const;
  return undefined;
}

export class Keeper {
  private running = false;
  private chain: Chain;
  private store: Store;
  private config: Pick<Config, "chainId" | "rpcUrl" | "escrow" | "options">;
  private key: Hex | undefined;
  private log: (message: string) => void;

  constructor(
    chain: Chain,
    store: Store,
    config: Pick<Config, "chainId" | "rpcUrl" | "escrow" | "options">,
    key: Hex | undefined,
    log: (message: string) => void = console.log,
  ) {
    this.chain = chain;
    this.store = store;
    this.config = config;
    this.key = key;
    this.log = log;
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const now = await this.chain.now();
      const negotiationWindow = await this.chain.negotiationWindow();
      for (const order of await this.store.listOrders()) {
        await this.remind(order, now);
        const action = dueAction(order, now, negotiationWindow);
        if (action) await this.execute(order.id, action);
        const option = await this.store.getOption(order.id);
        if (!option) continue;
        await this.remindOption(option, order, now);
        const optionAction = dueOption(option, order, now);
        if (optionAction) await this.execute(order.id, optionAction);
      }
    } finally {
      this.running = false;
    }
  }

  private async execute(id: number, functionName: NonNullable<ReturnType<typeof dueAction> | ReturnType<typeof dueOption>>) {
    if (!this.key) return;
    try {
      const wallet = createWalletClient({
        account: privateKeyToAccount(this.key),
        chain: defineAppChain(this.config),
        transport: http(this.config.rpcUrl),
      });
      // Simulasi dulu: order bisa saja sudah ditutup orang lain setelah terakhir diindeks.
      const target =
        functionName === "release" || functionName === "releaseExcess"
          ? { address: this.chain.options, abi: optionsAbi as Abi }
          : { address: this.chain.escrow, abi: escrowAbi as Abi };
      const { request } = await this.chain.client.simulateContract({
        account: wallet.account,
        ...target,
        functionName,
        args: [BigInt(id)],
      });
      const hash = await wallet.writeContract(request);
      await this.chain.client.waitForTransactionReceipt({ hash, timeout: 60_000 });
      this.log(`keeper: ${functionName} order #${id} ${hash}`);
    } catch (error) {
      this.log(`keeper: ${functionName} order #${id} gagal: ${(error as Error).message.split("\n")[0]}`);
    }
  }

  private async remind(order: Order, now: number) {
    const soon = (limit: number, hours: number) => now <= limit && now > limit - hours * HOUR;
    const send = (wallet: Order["freelancer"], kind: string, limit: number, text: string) =>
      this.store.addNotification(notification(`remind:${order.id}:${kind}:${limit}`, wallet, order.id, text));
    if (order.status === "Active" && soon(order.deadline, 6))
      await send(order.freelancer, "deadline", order.deadline, `Order #${order.id} is due in less than 6 hours.`);
    if (order.status === "Active" && now > order.deadline && now <= order.deadline + LATE_WINDOW)
      await send(
        order.client,
        "late",
        order.deadline,
        `Order #${order.id} is past its deadline. Take a full refund or extend it within 48 hours.`,
      );
    if (order.status === "Submitted" && soon(order.reviewDeadline, 12))
      await send(
        order.client,
        "review",
        order.reviewDeadline,
        `Order #${order.id} pays the freelancer automatically within 12 hours unless you act.`,
      );
  }

  private async remindOption(option: Option, order: Order, now: number) {
    const usable = option.status === "Active" && isFinal(order) && order.paidToFreelancer > 0n;
    if (usable && now <= option.expiry && now > option.expiry - 24 * HOUR)
      await this.store.addNotification(
        notification(
          `remind:${order.id}:option:${option.expiry}`,
          option.freelancer,
          order.id,
          `Your locked rate for Order #${order.id} expires within 24 hours. Swap now or let it end.`,
        ),
      );
  }
}
