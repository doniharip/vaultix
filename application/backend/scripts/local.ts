// Alat bantu blockchain lokal, dipakai oleh dev-chain.ts dan test.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  createTestClient,
  createWalletClient,
  getAddress,
  http,
  maxUint256,
  publicActions,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { defineAppChain } from "../src/chain.ts";
import { ANVIL_MNEMONIC } from "../src/config.ts";
import { escrowAbi, idrAbi, usdcAbi } from "../src/abi.ts";

export const account = (index: number) => mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: index });

function artifact(name: string): { abi: Abi; bytecode: { object: Hex } } {
  const url = new URL(`../../contracts/out/${name}.sol/${name}.json`, import.meta.url);
  if (!existsSync(url)) throw new Error("The contracts are not compiled yet. Run `npm run build:contracts`.");
  return JSON.parse(readFileSync(url, "utf8"));
}

export function anvilPath() {
  const installed = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
  return existsSync(installed) ? installed : "anvil";
}

export async function startAnvil(port: number, extra: string[] = []) {
  const child = spawn(anvilPath(), ["--port", String(port), "--silent", ...extra], { stdio: ["ignore", "ignore", "inherit"] });
  const rpcUrl = `http://127.0.0.1:${port}`;
  const local = connect(rpcUrl);
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw new Error("Anvil stopped while starting. Is the port already in use?");
    if (await local.test.getChainId().catch(() => 0)) break;
    if (i > 100) throw new Error("Anvil is not responding");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { child, rpcUrl, ...local };
}

export function connect(rpcUrl: string) {
  const chain = defineAppChain({ chainId: 31337, rpcUrl });
  const test = createTestClient({ chain, mode: "anvil", transport: http(rpcUrl), pollingInterval: 50 }).extend(publicActions);
  const wallet = (index: number) => createWalletClient({ account: account(index), chain, transport: http(rpcUrl) });

  async function mined(hash: Hex) {
    const receipt = await test.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`Transaction failed: ${hash}`);
    return receipt;
  }

  async function deploy(negotiationWindow = 48 * 3_600, arbiter = account(1).address) {
    const [admin, treasury] = [account(0).address, account(2).address];
    const owner = wallet(0);
    const create = async (name: string, args: unknown[]) => {
      const { abi, bytecode } = artifact(name);
      const receipt = await mined(await owner.deployContract({ abi, bytecode: bytecode.object, args }));
      return getAddress(receipt.contractAddress!);
    };
    const token = await create("MockUSDC", []);
    const rupiah = await create("MockIDR", []);
    const escrow = await create("VaultixEscrow", [token, admin, arbiter, treasury, 500, BigInt(negotiationWindow)]);
    const options = await create("VaultixOptions", [escrow, rupiah, admin]);
    await send(0, escrow, "setOptions", [options]);
    return { token, rupiah, escrow, options };
  }

  /** Memanggil fungsi kontrak sebagai wallet Anvil. Gagal dengan nama error kontrak. */
  async function send(index: number, address: Address, functionName: string, args: unknown[], abi: Abi = escrowAbi as Abi) {
    const { request } = await test.simulateContract({ account: account(index), address, abi, functionName, args });
    return mined(await wallet(index).writeContract(request));
  }

  type Contracts = Record<"token" | "rupiah" | "escrow" | "options", Address>;

  async function fundUsers({ token, rupiah, escrow, options }: Contracts, indexes: number[]) {
    for (const index of indexes) {
      await send(index, token, "faucet", [], usdcAbi as Abi);
      await send(index, rupiah, "faucet", [], idrAbi as Abi);
      await send(index, token, "approve", [escrow, maxUint256], usdcAbi as Abi);
      await send(index, token, "approve", [options, maxUint256], usdcAbi as Abi);
      await send(index, rupiah, "approve", [options, maxUint256], idrAbi as Abi);
    }
  }

  async function warp(seconds: number) {
    await test.increaseTime({ seconds });
    await test.mine({ blocks: 1 });
  }

  return { test, wallet, deploy, send, fundUsers, warp };
}
