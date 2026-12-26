// Menyalakan Anvil dengan isi terakhir yang disimpan. Saat pertama kali, kontrak di-deploy dulu.
// Tidak ada akun atau order contoh: isinya hanya dari orang yang connect wallet.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAddress, isAddressEqual, type Hex } from "viem";
import { escrowAbi } from "../src/abi.ts";
import { config } from "../src/config.ts";
import { account, startAnvil } from "./local.ts";

const FILE = join(config.dataDir, "chain.hex");
const port = Number(new URL(config.rpcUrl).port);

// Transaksi langsung masuk blok. Blok kosong tiap 10 detik hanya supaya jam blockchain terus berjalan.
const local = await startAnvil(port, ["--block-time", "10", "--mixed-mining"]);
const stop = () => local.child.kill();
process.on("exit", stop);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit());

const rpc = (method: string, params: unknown[] = []) => local.test.request({ method, params } as never) as Promise<unknown>;

/** Ditulis ke file sementara dulu, supaya file lama tetap utuh jika komputer mati di tengah jalan. */
async function save() {
  const state = (await rpc("anvil_dumpState")) as Hex;
  mkdirSync(config.dataDir, { recursive: true });
  writeFileSync(`${FILE}.tmp`, state);
  renameSync(`${FILE}.tmp`, FILE);
}

try {
  const wanted = process.env.ARBITER_ADDRESS ? getAddress(process.env.ARBITER_ADDRESS) : undefined;
  if (existsSync(FILE)) {
    await rpc("anvil_loadState", [readFileSync(FILE, "utf8")]);
    const arbiter = await local.test.readContract({ address: config.escrow, abi: escrowAbi, functionName: "arbiter" });
    if (wanted && !isAddressEqual(arbiter, wanted)) await local.send(0, config.escrow, "setArbiter", [wanted]);
  } else {
    if (existsSync(join(config.dataDir, "db"))) throw new Error("The saved blockchain is missing but the database is not. Run `npm run reset` to start over.");
    // Masa negosiasi 0 di lokal, supaya arbiter tidak perlu menunggu 48 jam saat mencoba sengketa.
    const { token, rupiah, escrow, options } = await local.deploy(0, wanted);
    if (escrow !== config.escrow || token !== config.token || rupiah !== config.rupiah || options !== config.options)
      throw new Error("Local contract addresses differ from the config");
  }
  await save();
  console.log(`Anvil is ready at ${local.rpcUrl}\nVaultixEscrow  ${config.escrow}\nVaultixOptions ${config.options}`);
  const arbiter = await local.test.readContract({ address: config.escrow, abi: escrowAbi, functionName: "arbiter" });
  if (isAddressEqual(arbiter, account(1).address)) console.log("No arbiter wallet is set. To decide disputes yourself, set ARBITER_ADDRESS before npm run dev.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

// Disimpan segera setelah ada transaksi, karena di Windows proses ini bisa dimatikan tanpa sempat menyimpan.
let seen = await local.test.getBlockNumber({ cacheTime: 0 });
let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    const head = await local.test.getBlockNumber({ cacheTime: 0 });
    let changed = false;
    for (let n = seen + 1n; n <= head; n++) changed ||= (await local.test.getBlock({ blockNumber: n })).transactions.length > 0;
    if (changed) await save();
    seen = head;
  } catch (error) {
    console.error(`Saving the blockchain failed: ${(error as Error).message.split("\n")[0]}`);
  } finally {
    busy = false;
  }
}, 500);
