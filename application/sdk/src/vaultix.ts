import {
  BaseError, ContractFunctionRevertedError, createPublicClient, defineChain, encodeFunctionData, erc20Abi, getAddress, http, keccak256, parseEventLogs, stringToHex,
  type Abi, type Address, type ContractFunctionArgs, type Hex, type PublicClient, type WalletClient,
} from "viem";
import { baseSepolia } from "viem/chains";
import { escrowAbi, optionsAbi } from "./abi.ts";
import { BASE_SEPOLIA, type Deployment } from "./deployments.ts";
import { nextSteps, OPTION_STATUS, ORDER_STATUS, type Option, type Order } from "./rules.ts";

/** Functions for the people in an order. Functions of the contract owner are left out on purpose. */
export const ORDER_ACTIONS = [
  "createOrder", "cancelOrder", "fundOrder", "requestExtension", "extendDeadline", "submitWork", "confirmCompletion", "claimAfterReview",
  "claimRefund", "refundClient", "rateOrder", "rejectWork", "proposeSettlement", "acceptSettlement", "resolveDispute", "resolveByTimeout",
] as const;
export const OPTION_ACTIONS = [
  "requestOption", "cancelRequest", "acceptOption", "exercise", "release", "releaseExcess", "requestExpiry", "cancelExpiry", "acceptExpiry",
] as const;
type OrderAction = (typeof ORDER_ACTIONS)[number];
type OptionAction = (typeof OPTION_ACTIONS)[number];
export type Action = OrderAction | OptionAction;
export type ActionArgs<A extends Action> = A extends OrderAction
  ? ContractFunctionArgs<typeof escrowAbi, "nonpayable", A>
  : A extends OptionAction
    ? ContractFunctionArgs<typeof optionsAbi, "nonpayable", A>
    : never;

/** A transaction that still has to be signed by a wallet. */
export interface PreparedTransaction {
  chainId: number;
  to: Address;
  data: Hex;
  value: "0";
}
/** Tokens that a contract takes from the sender. */
export interface Allowance {
  token: Address;
  spender: Address;
  amount: bigint;
}

export interface VaultixSettings {
  /** Defaults to the contracts on Base Sepolia. */
  deployment?: Deployment;
  /** Your own RPC. The public default can be slow or limited. */
  rpcUrl?: string;
  /** Only needed to send transactions. It needs an account. */
  wallet?: WalletClient;
}

/** The hash that ties an agreement to an order. Compare it before you deposit. */
export const hashTerms = (termsJson: string): Hex => keccak256(stringToHex(termsJson));

const isOption = (action: Action): action is OptionAction => (OPTION_ACTIONS as readonly string[]).includes(action);

export class Vaultix {
  readonly deployment: Deployment;
  readonly client: PublicClient;
  readonly wallet: WalletClient | undefined;

  constructor({ deployment = BASE_SEPOLIA, rpcUrl, wallet }: VaultixSettings = {}) {
    this.deployment = deployment;
    const url = rpcUrl ?? deployment.rpcUrl;
    const chain = deployment.chainId === baseSepolia.id
      ? baseSepolia
      : defineChain({
          id: deployment.chainId,
          name: `Chain ${deployment.chainId}`,
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: { default: { http: [url] } },
        });
    this.client = createPublicClient({ chain, transport: http(url) }) as PublicClient;
    this.wallet = wallet;
  }

  // ------------------------------------------------------------------ Read

  private get escrow() {
    return { address: this.deployment.escrow, abi: escrowAbi } as const;
  }

  /** Current settings of the escrow. A new fee only counts for orders created after the change. */
  async getProtocol() {
    const read = <const N extends "feeBps" | "arbiter" | "treasury" | "negotiationWindow" | "paused" | "orderCount">(functionName: N) =>
      this.client.readContract({ ...this.escrow, functionName });
    const [feeBps, arbiter, treasury, negotiationWindow, paused, orderCount] = await Promise.all([
      read("feeBps"), read("arbiter"), read("treasury"), read("negotiationWindow"), read("paused"), read("orderCount"),
    ]);
    return { feeBps, arbiter, treasury, negotiationWindow: Number(negotiationWindow), paused, orderCount: Number(orderCount) };
  }

  /** Returns null when the order does not exist. */
  async getOrder(id: number): Promise<Order | null> {
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const o = await this.client.readContract({ ...this.escrow, functionName: "getOrder", args: [BigInt(id)] });
    if (o.status === 0) return null;
    return {
      id,
      status: ORDER_STATUS[o.status]!,
      freelancer: o.freelancer,
      client: o.client,
      price: o.price,
      paidToFreelancer: o.paidToFreelancer,
      feeBps: o.feeBps,
      duration: Number(o.duration),
      fundBy: Number(o.fundBy),
      deadline: Number(o.deadline),
      reviewDeadline: Number(o.reviewDeadline),
      disputedAt: Number(o.disputedAt),
      endedAt: Number(o.endedAt),
      stars: o.stars,
      termsHash: o.termsHash,
    };
  }

  /** The newest orders of a wallet, as freelancer or client. Looks at the last `scan` orders of the contract. */
  async listOrders(wallet: Address, scan = 100): Promise<Order[]> {
    const owner = getAddress(wallet);
    const count = Number(await this.client.readContract({ ...this.escrow, functionName: "orderCount" }));
    const found: Order[] = [];
    for (let last = count; last > Math.max(0, count - scan); last -= 10) {
      const ids = Array.from({ length: 10 }, (_, i) => last - i).filter((id) => id > Math.max(0, count - scan));
      for (const order of await Promise.all(ids.map((id) => this.getOrder(id))))
        if (order && (order.freelancer === owner || order.client === owner)) found.push(order);
    }
    return found;
  }

  /** The rate option of an order. Returns null when none was requested. */
  async getOption(id: number): Promise<Option | null> {
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const o = await this.client.readContract({ address: this.deployment.options, abi: optionsAbi, functionName: "getOption", args: [BigInt(id)] });
    if (o.status === 0) return null;
    return {
      id,
      status: OPTION_STATUS[o.status]!,
      freelancer: o.freelancer,
      seller: o.seller,
      strike: o.strike,
      premium: o.premium,
      notional: o.notional,
      locked: o.locked,
      expiry: Number(o.expiry),
      pendingExpiry: Number(o.pendingExpiry),
      pendingPremium: o.pendingPremium,
    };
  }

  /** The latest proposal in a dispute. Returns null when there is none. */
  async getSettlement(id: number) {
    const s = await this.client.readContract({ ...this.escrow, functionName: "getSettlement", args: [BigInt(id)] });
    return BigInt(s.proposer) === 0n ? null : { proposer: s.proposer, priceToFreelancer: s.priceToFreelancer };
  }

  /** What can be done with an order right now, by the clock of the blockchain. */
  async getNextSteps(order: Order) {
    const [block, window] = await Promise.all([
      this.client.getBlock(),
      this.client.readContract({ ...this.escrow, functionName: "negotiationWindow" }),
    ]);
    const steps = nextSteps(order, Number(block.timestamp), Number(window));
    if (!steps.some((s) => s.action === "acceptSettlement")) return steps;
    const proposal = await this.getSettlement(order.id);
    return steps.flatMap((step) => {
      if (step.action !== "acceptSettlement") return [step];
      // Only the side that did not make the proposal can accept it.
      return proposal ? [{ ...step, by: [proposal.proposer === order.client ? ("freelancer" as const) : ("client" as const)] }] : [];
    });
  }

  // ----------------------------------------------------------------- Write

  private target(action: Action) {
    return isOption(action)
      ? { address: this.deployment.options, abi: optionsAbi as Abi }
      : { address: this.deployment.escrow, abi: escrowAbi as Abi };
  }

  /** Builds a transaction without sending it. Any wallet can sign the result. */
  prepare<A extends Action>(action: A, args: ActionArgs<A>): PreparedTransaction {
    const { address, abi } = this.target(action);
    return {
      chainId: this.deployment.chainId,
      to: address,
      data: encodeFunctionData({ abi, functionName: action as string, args: args as readonly unknown[] }),
      value: "0",
    };
  }

  /** The tokens a contract will take for this action, or null when it takes none. */
  async getAllowance<A extends Action>(action: A, args: ActionArgs<A>): Promise<Allowance | null> {
    const values = args as readonly unknown[];
    const { escrow, options, token, rupiah } = this.deployment;
    const id = Number(values[0]);
    switch (action as Action) {
      case "fundOrder": {
        const order = await this.getOrder(id);
        if (!order) throw new Error(`Order ${id} does not exist`);
        return { token, spender: escrow, amount: order.price };
      }
      case "acceptOption": {
        const option = await this.getOption(id);
        if (!option) throw new Error(`Order ${id} has no option`);
        // The contract rounds the rupiah it locks up, in favour of the freelancer.
        return { token: rupiah, spender: options, amount: (option.notional * option.strike + 9_999n) / 10_000n };
      }
      case "requestOption":
      case "requestExpiry":
        return { token, spender: options, amount: values[2] as bigint };
      case "exercise":
        return { token, spender: options, amount: values[1] as bigint };
      default:
        return null;
    }
  }

  /** True when the owner already lets the contract take this amount. */
  async isAllowed({ token, spender, amount }: Allowance, owner: Address) {
    return (await this.client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, spender] })) >= amount;
  }

  /** Builds the transaction that lets a contract take exactly this amount. */
  prepareApproval({ token, spender, amount }: Allowance): PreparedTransaction {
    return {
      chainId: this.deployment.chainId,
      to: token,
      data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] }),
      value: "0",
    };
  }

  /** Checks if a transaction would work now. Throws a readable error when the contract refuses it. */
  async simulate<A extends Action>(action: A, args: ActionArgs<A>, from: Address) {
    const { address, abi } = this.target(action);
    try {
      return await this.client.simulateContract({ account: from, address, abi, functionName: action, args: args as readonly unknown[] });
    } catch (error) {
      throw readable(error);
    }
  }

  /**
   * Sends a transaction and waits for it. It first allows the contract to take the exact amount it needs, when it needs any.
   * Returns the transaction hash.
   */
  async execute<A extends Action>(action: A, args: ActionArgs<A>): Promise<Hex> {
    const { wallet } = this;
    const account = wallet?.account;
    if (!wallet || !account) throw new Error("Pass a wallet with an account to send transactions");
    if ((await wallet.getChainId()) !== this.deployment.chainId) throw new Error(`The wallet has to be on chain ${this.deployment.chainId}`);
    const chain = this.client.chain;

    const need = await this.getAllowance(action, args);
    if (need) {
      const [balance, allowed] = await Promise.all([
        this.client.readContract({ address: need.token, abi: erc20Abi, functionName: "balanceOf", args: [account.address] }),
        this.isAllowed(need, account.address),
      ]);
      if (balance < need.amount) throw new Error("The wallet does not have enough tokens for this");
      if (!allowed)
        await this.confirmed(await wallet.writeContract({ account, chain, address: need.token, abi: erc20Abi, functionName: "approve", args: [need.spender, need.amount] }));
    }
    const { address, abi } = this.target(action);
    try {
      await this.simulate(action, args, account.address);
      return await this.confirmed(await wallet.writeContract({ account, chain, address, abi, functionName: action, args: args as readonly unknown[] }));
    } catch (error) {
      throw readable(error);
    }
  }

  private async confirmed(hash: Hex) {
    const receipt = await this.client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`Transaction ${hash} failed`);
    return hash;
  }

  /** The order id that a `createOrder` transaction made. */
  async getCreatedOrderId(hash: Hex) {
    const { logs } = await this.client.getTransactionReceipt({ hash });
    const [event] = parseEventLogs({ abi: escrowAbi, eventName: "OrderCreated", logs: logs.filter((log) => getAddress(log.address) === getAddress(this.deployment.escrow)) });
    if (!event) throw new Error(`Transaction ${hash} did not create an order`);
    return Number(event.args.id);
  }
}

const REASONS: Record<string, string> = {
  Unauthorized: "This wallet may not do that",
  InvalidStatus: "The order or option is not in the right state for this",
  TooEarly: "It is too early for this",
  TooLate: "The time for this has passed",
  InvalidTerms: "The hash does not match the order, or was used before",
  InvalidAmount: "The amount is not allowed",
  InvalidStars: "A rating has 1 to 5 stars",
  SettlementMismatch: "There is no matching proposal from the other side",
  OfferMismatch: "The numbers do not match the request",
  AlreadyRated: "This order already has a rating",
  DeadlineBeyondOption: "The deadline would end too close to the end of the option",
};

/** Thrown when a contract refuses a call. `code` is the name of the Solidity error. */
export class VaultixError extends Error {
  readonly code: string;
  constructor(code: string, options?: ErrorOptions) {
    super(`${REASONS[code] ?? "The contract refused this"} (${code})`, options);
    this.name = "VaultixError";
    this.code = code;
  }
}
function readable(error: unknown) {
  const revert = error instanceof BaseError ? error.walk((e) => e instanceof ContractFunctionRevertedError) : null;
  if (!(revert instanceof ContractFunctionRevertedError)) return error;
  return new VaultixError(revert.data?.errorName ?? "Unknown", { cause: error });
}
