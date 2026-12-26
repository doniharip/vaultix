// Menyalakan Anvil dan men-deploy kontrak. Tidak ada akun atau order contoh: isinya hanya dari orang yang connect wallet.
import { getAddress } from "viem";
import { config } from "../src/config.ts";
import { startAnvil } from "./local.ts";

const local = await startAnvil(8545);
const stop = () => local.child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);

try {
  const arbiter = process.env.ARBITER_ADDRESS ? getAddress(process.env.ARBITER_ADDRESS) : undefined;
  // Masa negosiasi 0 di lokal, supaya arbiter tidak perlu menunggu 48 jam saat mencoba sengketa.
  const { token, rupiah, escrow, options } = await local.deploy(0, arbiter);
  if (escrow !== config.escrow || token !== config.token || rupiah !== config.rupiah || options !== config.options)
    throw new Error("Local contract addresses differ from the config");
  // Blok baru tiap 2 detik supaya jam blockchain terus berjalan.
  await local.test.setIntervalMining({ interval: 2 });
  console.log(`Anvil is ready at ${local.rpcUrl}\nMockUSDC       ${token}\nMockIDR        ${rupiah}\nVaultixEscrow  ${escrow}\nVaultixOptions ${options}`);
  if (!arbiter) console.log("No arbiter wallet is set. To decide disputes yourself, set ARBITER_ADDRESS before npm run dev.");
} catch (error) {
  console.error(error);
  process.exit(1);
}
