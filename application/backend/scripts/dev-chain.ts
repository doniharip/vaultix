// Menyalakan Anvil, men-deploy kontrak, lalu membuat riwayat order contoh.
import type { Abi } from "viem";
import { escrowAbi, optionsAbi } from "../src/abi.ts";
import { config } from "../src/config.ts";
import { DEMO, SEED_ORDERS, seedAgreements } from "../src/seed.ts";
import { startAnvil } from "./local.ts";

const DAY = 86_400;
const indexOf = { [DEMO.client]: 3, [DEMO.freelancerA]: 4, [DEMO.freelancerB]: 5, [DEMO.freelancerC]: 6 } as Record<string, number>;
const SELLER = 8;
const now = Math.floor(Date.now() / 1_000);

// Blockchain dimulai 10 hari lalu supaya order yang lewat tenggat bisa dibuat tanpa jam blockchain mendahului jam asli.
const local = await startAnvil(8545, ["--timestamp", String(now - 10 * DAY)]);
const stop = () => local.child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);

try {
  // Demo memakai masa negosiasi 0 supaya arbiter bisa langsung memutuskan sengketa.
  const contracts = await local.deploy(0);
  const { token, rupiah, escrow, options } = contracts;
  if (escrow !== config.escrow || token !== config.token || rupiah !== config.rupiah || options !== config.options)
    throw new Error("Local contract addresses differ from the config");
  await local.fundUsers(contracts, [3, 4, 5, 6, SELLER]);

  for (const [i, agreement] of seedAgreements(config).entries()) {
    const id = BigInt(i + 1);
    const { stars, refund, option } = SEED_ORDERS[i]!.outcome;
    const freelancer = indexOf[agreement.freelancer]!;
    const { client, price, duration, termsHash } = agreement;
    await local.send(freelancer, escrow, "createOrder", [client, price, BigInt(duration), termsHash]);
    await local.send(3, escrow, "fundOrder", [id, termsHash]);
    const optionCall = (index: number, name: string, args: unknown[]) =>
      local.send(index, options, name, args, optionsAbi as Abi);
    if (option) {
      const { deadline } = await local.test.readContract({ address: escrow, abi: escrowAbi, functionName: "getOrder", args: [id] });
      const terms = [id, option.strike, option.premium, deadline + BigInt(3 * DAY)];
      await optionCall(freelancer, "requestOption", terms);
      await optionCall(SELLER, "acceptOption", terms);
    }
    if (refund) {
      await local.warp(duration + 60);
      await local.send(3, escrow, "claimRefund", [id]);
      await local.send(3, escrow, "rateOrder", [id, stars]);
    } else {
      await local.send(freelancer, escrow, "submitWork", [id, termsHash]);
      await local.send(3, escrow, "confirmCompletion", [id, stars]);
      if (option) await optionCall(freelancer, "exercise", [id, (price * 95n) / 100n]);
    }
  }
  await local.test.setNextBlockTimestamp({ timestamp: BigInt(Math.floor(Date.now() / 1_000)) });
  await local.test.mine({ blocks: 1 });
  // Blok baru tiap 2 detik supaya jam blockchain terus berjalan.
  await local.test.setIntervalMining({ interval: 2 });
  console.log(`Anvil is ready at ${local.rpcUrl}\nMockUSDC       ${token}\nMockIDR        ${rupiah}\nVaultixEscrow  ${escrow}\nVaultixOptions ${options}`);
} catch (error) {
  console.error(error);
  process.exit(1);
}
