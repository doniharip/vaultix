import { buildApp } from "./app.ts";
import { Chain } from "./chain.ts";
import { config } from "./config.ts";
import { Indexer } from "./indexer.ts";
import { Keeper } from "./keeper.ts";
import { fetchRate } from "./rate.ts";
import { seed } from "./seed.ts";
import { MemoryStore } from "./store.ts";

const store = new MemoryStore(config.demoSeed ? undefined : null);
if (config.demoSeed) await seed(store, config);

const chain = new Chain(config);
const indexer = new Indexer(chain, store, config);
const keeper = new Keeper(chain, store, config, config.keeperKey);
const app = await buildApp(config, store, chain, true);

const actualChainId = await chain.client.getChainId();
if (actualChainId !== config.chainId) throw new Error(`The RPC is on chain ${actualChainId}, expected ${config.chainId}`);

function every(ms: number, name: string, task: () => Promise<void>) {
  const run = () => task().catch((error: Error) => app.log.error(`${name}: ${error.message.split("\n")[0]}`));
  void run();
  return setInterval(run, ms);
}
const timers = [every(2_000, "indexer", () => indexer.tick()), every(10_000, "keeper", () => keeper.tick())];

if (config.rateUrl) timers.push(every(15 * 60_000, "rate", async () => store.setRate(await fetchRate(config.rateUrl))));

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    timers.forEach(clearInterval);
    await app.close();
    process.exit(0);
  });

await app.listen({ port: config.port, host: "127.0.0.1" });
