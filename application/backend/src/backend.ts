import { join } from "node:path";
import { buildApp } from "./app.ts";
import { Chain } from "./chain.ts";
import { config } from "./config.ts";
import { openDb } from "./db.ts";
import { Indexer } from "./indexer.ts";
import { Keeper } from "./keeper.ts";
import { fetchRate } from "./rate.ts";
import { Store } from "./store.ts";

/** Menyiapkan semua bagian backend, tanpa menjalankan jadwalnya. */
export async function openBackend() {
  const chain = new Chain(config);
  const actualChainId = await chain.client.getChainId();
  if (actualChainId !== config.chainId) throw new Error(`The RPC is on chain ${actualChainId}, expected ${config.chainId}`);
  const firstBlock = await chain.blockHash(config.startBlock);
  if (!firstBlock) throw new Error(`The RPC does not have block ${config.startBlock} yet. Try again.`);

  const db = await openDb({ url: config.databaseUrl, dir: join(config.dataDir, "db") });
  try {
    const store = new Store(db);
    await store.bindDeployment(`${config.chainId}:${config.escrow}:${firstBlock}`);
    const app = await buildApp(config, store, chain, true);
    return {
      db,
      store,
      app,
      indexer: new Indexer(chain, store, config),
      keeper: new Keeper(chain, store, config, config.keeperKey),
      updateRate: async () => store.setRate(await fetchRate(config.rateUrl)),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}
