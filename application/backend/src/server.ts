import { join } from "node:path";
import { buildApp } from "./app.ts";
import { Chain } from "./chain.ts";
import { config } from "./config.ts";
import { openDb } from "./db.ts";
import { Indexer } from "./indexer.ts";
import { Keeper } from "./keeper.ts";
import { fetchRate } from "./rate.ts";
import { Store } from "./store.ts";

const chain = new Chain(config);
const actualChainId = await chain.client.getChainId();
if (actualChainId !== config.chainId) throw new Error(`The RPC is on chain ${actualChainId}, expected ${config.chainId}`);

const db = await openDb({ url: config.databaseUrl, dir: join(config.dataDir, "db") });
const store = new Store(db);
const firstBlock = await chain.blockHash(config.startBlock);
if (!firstBlock) throw new Error(`The RPC does not have block ${config.startBlock} yet. Try again.`);
await store.bindDeployment(`${config.chainId}:${config.escrow}:${firstBlock}`);

const indexer = new Indexer(chain, store, config);
const keeper = new Keeper(chain, store, config, config.keeperKey);
const app = await buildApp(config, store, chain, true);

const running = new Set<Promise<void>>();
function every(ms: number, name: string, task: () => Promise<void>) {
  const run = () => {
    const job: Promise<void> = task()
      .catch((error: Error) => app.log.error(`${name}: ${error.message.split("\n")[0]}`))
      .finally(() => running.delete(job));
    running.add(job);
  };
  run();
  return setInterval(run, ms);
}
const timers = [
  every(2_000, "indexer", () => indexer.tick()),
  every(10_000, "keeper", () => keeper.tick()),
  every(15 * 60_000, "rate", async () => store.setRate(await fetchRate(config.rateUrl))),
];

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, async () => {
    timers.forEach(clearInterval);
    await app.close();
    await Promise.all(running);
    await db.close();
    process.exit(0);
  });

await app.listen({ port: config.port, host: "127.0.0.1" });
