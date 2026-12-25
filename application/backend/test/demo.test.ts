import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ARBITER, CLIENT, FREELANCER, NOTE, setup } from "./helpers.ts";

const DAY = 24 * 3_600;
let t: Awaited<ReturnType<typeof setup>>;

// Pengaturan yang sama dengan demo lokal: masa negosiasi 0.
before(async () => void (t = await setup(8603, 0)));
after(() => t.close());

test("demo: arbiter langsung memutuskan sengketa", async () => {
  assert.equal((await t.api.call(null, "GET", "/config")).json().negotiationWindow, 0);
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.send(CLIENT, "rejectWork", id, NOTE);
  await t.warp(1);
  await t.send(ARBITER, "resolveDispute", id, 600_000_000n, NOTE);
  const order = await t.order(id);
  assert.equal(order.status, "Resolved");
  assert.deepEqual([order.payout.toFreelancer, order.payout.toClient, order.payout.fee], ["600000000", "400000000", "0"]);
});

test("demo: keeper menunggu 7 hari sebelum membagi dana 50:50", async () => {
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.send(CLIENT, "rejectWork", id, NOTE);
  await t.api.indexer.tick();
  await t.warp(7 * DAY - 60);
  await t.api.keeper.tick();
  assert.equal((await t.order(id)).status, "Disputed");
  await t.warp(120);
  await t.api.keeper.tick();
  assert.equal((await t.order(id)).status, "Resolved");
});
