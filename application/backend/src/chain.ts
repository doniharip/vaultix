import { BlockNotFoundError, createPublicClient, defineChain, http, type Address, type PublicClient } from "viem";
import { escrowAbi, optionsAbi } from "./abi.ts";
import type { Config } from "./config.ts";
import { OPTION_STATUS, STATUS, type Option, type Order } from "./types.ts";

export function defineAppChain(config: Pick<Config, "chainId" | "rpcUrl">) {
  return defineChain({
    id: config.chainId,
    name: `chain-${config.chainId}`,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [config.rpcUrl] } },
  });
}

export class Chain {
  readonly client: PublicClient;
  readonly escrow: Address;
  readonly options: Address;

  constructor(config: Pick<Config, "chainId" | "rpcUrl" | "escrow" | "options">) {
    this.client = createPublicClient({ chain: defineAppChain(config), transport: http(config.rpcUrl) });
    this.escrow = config.escrow;
    this.options = config.options;
  }

  head() {
    return this.client.getBlockNumber({ cacheTime: 0 });
  }

  /** Waktu blok terakhir, karena kontrak memakai jam blockchain dan bukan jam server. */
  async now() {
    return Number((await this.client.getBlock({ blockTag: "latest" })).timestamp);
  }

  /** Undefined jika node belum punya blok itu. */
  async blockHash(blockNumber: bigint) {
    return this.client.getBlock({ blockNumber }).then((b) => b.hash, (error) => {
      if (error instanceof BlockNotFoundError) return undefined;
      throw error;
    });
  }

  arbiter() {
    return this.client.readContract({ address: this.escrow, abi: escrowAbi, functionName: "arbiter" });
  }

  feeBps() {
    return this.client.readContract({ address: this.escrow, abi: escrowAbi, functionName: "feeBps" });
  }

  /** Jeda dalam detik sebelum arbiter boleh memutuskan. */
  async negotiationWindow() {
    return Number(
      await this.client.readContract({ address: this.escrow, abi: escrowAbi, functionName: "negotiationWindow" }),
    );
  }

  /** Event kedua kontrak, diurutkan sesuai kejadiannya di blockchain. */
  async events(fromBlock: bigint, toBlock: bigint) {
    const range = { fromBlock, toBlock, strict: true } as const;
    const [orders, options] = await Promise.all([
      this.client.getContractEvents({ address: this.escrow, abi: escrowAbi, ...range }),
      this.client.getContractEvents({ address: this.options, abi: optionsAbi, ...range }),
    ]);
    return [...orders, ...options].sort((a, b) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex);
  }

  async order(id: number): Promise<Order> {
    const o = await this.client.readContract({
      address: this.escrow,
      abi: escrowAbi,
      functionName: "getOrder",
      args: [BigInt(id)],
    });
    return {
      id,
      freelancer: o.freelancer,
      client: o.client,
      price: o.price,
      paidToFreelancer: o.paidToFreelancer,
      duration: Number(o.duration),
      feeBps: o.feeBps,
      status: STATUS[o.status]!,
      stars: o.stars,
      fundBy: Number(o.fundBy),
      deadline: Number(o.deadline),
      reviewDeadline: Number(o.reviewDeadline),
      disputedAt: Number(o.disputedAt),
      endedAt: Number(o.endedAt),
      termsHash: o.termsHash,
    };
  }

  async option(id: number): Promise<Option> {
    const o = await this.client.readContract({
      address: this.options,
      abi: optionsAbi,
      functionName: "getOption",
      args: [BigInt(id)],
    });
    return {
      id,
      freelancer: o.freelancer,
      seller: o.seller,
      status: OPTION_STATUS[o.status]!,
      strike: o.strike,
      premium: o.premium,
      notional: o.notional,
      locked: o.locked,
      expiry: Number(o.expiry),
      pendingExpiry: Number(o.pendingExpiry),
      pendingPremium: o.pendingPremium,
    };
  }
}
