import type { Address } from "viem";

export interface Deployment {
  chainId: number;
  rpcUrl: string;
  escrow: Address;
  options: Address;
  /** Mock USDC, 6 decimals. */
  token: Address;
  /** Mock rupiah, 2 decimals. */
  rupiah: Address;
}

/** The public testnet deployment. The tokens are mocks without value. */
export const BASE_SEPOLIA: Deployment = {
  chainId: 84532,
  rpcUrl: "https://base-sepolia-rpc.publicnode.com",
  escrow: "0x5651c380EB2F5B7007E099f7B311f8F51666d052",
  options: "0x147753B0F044D77D89e704f5d265FDd529466364",
  token: "0x6c577ef10aFFf57d1C2EBc13DE8Dd2E9EbFe9eaB",
  rupiah: "0x1fC29313A59cD895E734662908b776bBc8Ba548c",
};
