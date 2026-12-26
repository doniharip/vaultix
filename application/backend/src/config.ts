import { fileURLToPath } from "node:url";
import { getAddress, toHex, type Address, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

/** Mnemonic bawaan Anvil yang diketahui umum. Jangan pernah dipakai di luar blockchain lokal. */
export const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";

const env = process.env;
const chainId = Number(env.CHAIN_ID || 31337);
const local = chainId === 31337;

function address(name: string, localDefault: string): Address {
  const value = env[name] || (local ? localDefault : "");
  if (!value) throw new Error(`${name} is required for chain ${chainId}`);
  return getAddress(value);
}

const localKeeperKey = () =>
  toHex(mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: 9 }).getHdKey().privateKey!);

/** Alamat lokal selalu sama karena wallet pertama Anvil men-deploy empat kontrak ini lebih dulu. */
if (!local && !env.DATABASE_URL) throw new Error(`DATABASE_URL is required for chain ${chainId}`);

export const config = {
  chainId,
  rpcUrl: env.RPC_URL || "http://127.0.0.1:8545",
  escrow: address("ESCROW_ADDRESS", "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0"),
  token: address("TOKEN_ADDRESS", "0x5FbDB2315678afecb367f032d93F642f64180aa3"),
  rupiah: address("RUPIAH_ADDRESS", "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512"),
  options: address("OPTIONS_ADDRESS", "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9"),
  startBlock: BigInt(env.START_BLOCK || 0),
  confirmations: BigInt(env.CONFIRMATIONS || (local ? 0 : 3)),
  webOrigin: env.WEB_ORIGIN || "http://localhost:3000",
  port: Number(env.PORT || 4000),
  keeperKey: (env.KEEPER_PRIVATE_KEY || (local ? localKeeperKey() : undefined)) as Hex | undefined,
  /** Tanpa URL, database lokal disimpan di folder data bersama isi blockchain lokal. */
  databaseUrl: env.DATABASE_URL || undefined,
  dataDir: env.DATA_DIR || fileURLToPath(new URL("../../.data/", import.meta.url)),
  local,
  /** Kurs USD ke rupiah, hanya untuk tampilan. */
  rateUrl: env.RATE_URL || "https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR",
};

export type Config = typeof config;
