import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAddress, isHex, toHex, type Address, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

/** Mnemonic bawaan Anvil yang diketahui umum. Jangan pernah dipakai di luar blockchain lokal. */
export const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";

const env = process.env;
// Blockchain lokal tidak ada di Vercel, jadi di sana pilihannya langsung Base Sepolia.
const chainId = Number(env.CHAIN_ID || (env.VERCEL ? 84532 : 31337));
const local = chainId === 31337;

/** Kontrak yang dipakai per jaringan. Alamat lokal selalu sama karena wallet pertama Anvil men-deploy empat kontrak ini lebih dulu. */
const DEPLOYMENTS: Record<number, { rpcUrl: string; startBlock: number; escrow: string; options: string; token: string; rupiah: string }> = {
  31337: {
    rpcUrl: "http://127.0.0.1:8545",
    startBlock: 0,
    escrow: "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
    options: "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
    token: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    rupiah: "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
  },
  // Base Sepolia
  84532: {
    rpcUrl: "https://base-sepolia-rpc.publicnode.com",
    startBlock: 76_826_586,
    escrow: "0x5651c380EB2F5B7007E099f7B311f8F51666d052",
    options: "0x147753B0F044D77D89e704f5d265FDd529466364",
    token: "0x6c577ef10aFFf57d1C2EBc13DE8Dd2E9EbFe9eaB",
    rupiah: "0x1fC29313A59cD895E734662908b776bBc8Ba548c",
  },
};
const deployment = DEPLOYMENTS[chainId];

function address(name: string, known?: string): Address {
  const value = env[name] || known;
  if (!value) throw new Error(`${name} is required for chain ${chainId}`);
  return getAddress(value);
}

const localKeeperKey = () =>
  toHex(mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: 9 }).getHdKey().privateKey!);

/** MetaMask menyalin private key tanpa "0x". Isinya tidak pernah ikut ditulis di pesan error. */
function keeperKey(): Hex | undefined {
  const value = env.KEEPER_PRIVATE_KEY?.trim();
  if (!value) return local ? localKeeperKey() : undefined;
  const key = value.startsWith("0x") ? value : `0x${value}`;
  if (!isHex(key) || key.length !== 66) throw new Error("KEEPER_PRIVATE_KEY is not a valid private key");
  return key;
}

// Di hosting, folder data bisa hilang setiap deploy. Jadi di luar blockchain lokal tempat penyimpanannya harus dipilih dengan sengaja.
if (!local && !env.DATABASE_URL && !env.DATA_DIR) throw new Error(`DATABASE_URL is required for chain ${chainId}`);

/** Alamat produksi diberikan oleh Vercel, jadi tidak perlu diisi sendiri. */
const vercelOrigin = env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;

export const config = {
  chainId,
  rpcUrl: env.RPC_URL || deployment?.rpcUrl || "http://127.0.0.1:8545",
  escrow: address("ESCROW_ADDRESS", deployment?.escrow),
  token: address("TOKEN_ADDRESS", deployment?.token),
  rupiah: address("RUPIAH_ADDRESS", deployment?.rupiah),
  options: address("OPTIONS_ADDRESS", deployment?.options),
  startBlock: BigInt(env.START_BLOCK || deployment?.startBlock || 0),
  confirmations: BigInt(env.CONFIRMATIONS || (local ? 0 : 3)),
  webOrigin: env.WEB_ORIGIN || vercelOrigin || "http://localhost:3000",
  port: Number(env.PORT || 4000),
  /** Di komputer sendiri backend tidak terbuka ke jaringan. Server sendiri mengisi 0.0.0.0. */
  host: env.HOST || "127.0.0.1",
  keeperKey: keeperKey(),
  /** Tanpa URL, database lokal disimpan di folder data bersama isi blockchain lokal. */
  databaseUrl: env.DATABASE_URL || undefined,
  dataDir: env.DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), "../../.data"),
  local,
  /** Kurs USD ke rupiah, hanya untuk tampilan. */
  rateUrl: env.RATE_URL || "https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR",
};

export type Config = typeof config;
