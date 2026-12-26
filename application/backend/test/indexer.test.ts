import { test } from "node:test";
import assert from "node:assert/strict";
import type { Chain } from "../src/chain.ts";
import { openDb } from "../src/db.ts";
import { Indexer } from "../src/indexer.ts";
import { Store } from "../src/store.ts";

test("indexer: RPC yang membatasi 200 blok tetap terbaca lengkap, dan RPC mati tetap dilaporkan", async () => {
  const db = await openDb();
  try {
    const store = new Store(db);
    const read: [bigint, bigint][] = [];
    let down = false;
    const chain = {
      head: async () => 5_003n,
      blockHash: async (n: bigint) => `0x${n.toString(16)}`,
      events: async (from: bigint, to: bigint) => {
        if (down || to - from >= 200n) throw new Error("eth_getLogs is limited to a 200 range");
        read.push([from, to]);
        return [];
      },
    } as unknown as Chain;
    const options = { startBlock: 1n, confirmations: 3n, local: false };
    await new Indexer(chain, store, options).tick();
    assert.equal(read[0]![0], 1n);
    assert.equal(read.at(-1)![1], 5_000n);
    for (let i = 1; i < read.length; i++) assert.equal(read[i]![0], read[i - 1]![1] + 1n); // tidak ada blok terlewat
    assert.equal((await store.getCursor())!.block, 5_000n);

    down = true;
    await store.resetChain();
    await assert.rejects(new Indexer(chain, store, options).tick(), /limited/);
    assert.equal(await store.getCursor(), undefined);
  } finally {
    await db.close();
  }
});
