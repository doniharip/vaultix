import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ARBITER, CLIENT, FREELANCER, NOTE, SELLER, STRANGER, setup } from "./helpers.ts";

const HOUR = 3_600;
const DAY = 24 * HOUR;
let t: Awaited<ReturnType<typeof setup>>;

before(async () => void (t = await setup(8601)));
after(() => t.close());

const paid = (order: any) => [order.payout.toFreelancer, order.payout.toClient, order.payout.fee].map((v) => Number(v) / 1e6);

test("alur normal: selesai, bintang, ulasan, dan notifikasi", async () => {
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  let order = await t.order(id);
  assert.equal(order.status, "Submitted");
  assert.equal((await t.api.call(CLIENT, "POST", `/orders/${id}/review`, { text: "Bagus" })).statusCode, 409);

  await t.send(CLIENT, "confirmCompletion", id, 5);
  order = await t.order(id);
  assert.equal(order.status, "Completed");
  assert.equal(order.stars, 5);
  assert.deepEqual(paid(order), [950, 0, 50]);

  assert.equal((await t.api.call(FREELANCER, "POST", `/orders/${id}/review`, { text: "Bagus" })).statusCode, 403);
  assert.equal((await t.api.call(CLIENT, "POST", `/orders/${id}/review`, { text: "Bagus" })).statusCode, 200);
  assert.equal((await t.api.call(CLIENT, "POST", `/orders/${id}/review`, { text: "Lagi" })).statusCode, 409);
  assert.equal((await t.order(id)).review, "Bagus");

  const texts = (await t.api.call(FREELANCER, "GET", "/notifications")).json().map((n: any) => n.text);
  assert.ok(texts.some((x: string) => x.includes(`#${id} has been funded`)));
  assert.ok(texts.some((x: string) => x.includes(`5 stars for Order #${id}`)));
});

test("klien diam: keeper mencairkan ke freelancer tanpa rating", async () => {
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.api.indexer.tick();
  await t.warp(47 * HOUR);
  await t.api.keeper.tick();
  assert.equal((await t.order(id)).status, "Submitted"); // belum waktunya
  await t.warp(HOUR + 5);
  await t.api.keeper.tick();
  const order = await t.order(id);
  assert.equal(order.status, "Completed");
  assert.equal(order.stars, 0);
  assert.deepEqual(paid(order), [950, 0, 50]);
});

test("tidak dikirim: 48 jam pertama milik klien, setelah itu keeper", async () => {
  const id = await t.active();
  await t.api.indexer.tick();
  await t.warp(DAY + HOUR);
  await t.api.keeper.tick();
  assert.equal((await t.order(id)).status, "Active");
  await assert.rejects(t.send(FREELANCER, "claimRefund", id), /Unauthorized/);
  await t.warp(2 * DAY);
  await t.api.keeper.tick();
  const order = await t.order(id);
  assert.equal(order.status, "Refunded");
  assert.deepEqual(paid(order), [0, 1000, 0]);
  await t.send(CLIENT, "rateOrder", id, 1);
  assert.equal((await t.order(id)).stars, 1);
});

test("damai: usulan terbaru tampil lalu dana dibagi", async () => {
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.send(CLIENT, "rejectWork", id, NOTE);
  await t.send(FREELANCER, "proposeSettlement", id, 800_000_000n);
  await t.send(FREELANCER, "proposeSettlement", id, 600_000_000n);
  let order = await t.order(id);
  assert.equal(order.settlement.priceToFreelancer, "600000000");
  await assert.rejects(t.send(CLIENT, "acceptSettlement", id, 800_000_000n), /SettlementMismatch/);
  await t.send(CLIENT, "acceptSettlement", id, 600_000_000n);
  order = await t.order(id);
  assert.equal(order.status, "Settled");
  assert.deepEqual(paid(order), [570, 400, 30]);
});

test("arbiter: lihat bukti, simpan alasan, lalu bagi dana", async () => {
  const id = await t.active();
  const early = await t.order(id, ARBITER);
  assert.equal(early.error, "Order not found"); // arbiter tidak bisa melihat order biasa

  const evidence = await t.api.call(CLIENT, "POST", `/orders/${id}/evidence`, "Hasil tidak sesuai brief", "text/plain");
  assert.equal(evidence.statusCode, 200);
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.send(CLIENT, "rejectWork", id, evidence.json().hash);
  await t.api.indexer.tick();
  const queue = (await t.api.call(ARBITER, "GET", "/arbiter/disputes")).json();
  assert.ok(queue.some((o: any) => o.id === id));
  assert.equal((await t.api.call(ARBITER, "GET", `/orders/${id}/evidence`)).json()[0].text, "Hasil tidak sesuai brief");

  const reason = "Hasil berbeda jauh dari kesepakatan.";
  const { reasonHash } = (await t.api.call(ARBITER, "POST", `/arbiter/disputes/${id}/reason`, { text: reason })).json();
  await assert.rejects(t.send(ARBITER, "resolveDispute", id, 0n, reasonHash), /TooEarly/);
  await t.warp(2 * DAY + 5);
  await t.send(ARBITER, "resolveDispute", id, 0n, reasonHash);
  const order = await t.order(id, FREELANCER);
  assert.equal(order.status, "Resolved");
  assert.equal(order.reason, reason);
  assert.deepEqual(paid(order), [0, 1000, 0]);
});

test("arbiter diam: keeper membagi dana 50:50", async () => {
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.send(CLIENT, "rejectWork", id, NOTE);
  await t.api.indexer.tick();
  await t.warp(9 * DAY + 5);
  await t.api.keeper.tick();
  const order = await t.order(id);
  assert.equal(order.status, "Resolved");
  assert.deepEqual(paid(order), [500, 500, 0]);
});

test("perpanjangan: permintaan tampil sampai klien setuju", async () => {
  const id = await t.active();
  const { deadline } = await t.order(id);
  await t.send(FREELANCER, "requestExtension", id, BigInt(deadline + DAY));
  assert.equal((await t.order(id)).extension, deadline + DAY);
  await t.send(CLIENT, "extendDeadline", id, BigInt(deadline + DAY));
  const order = await t.order(id);
  assert.equal(order.extension, null);
  assert.equal(order.deadline, deadline + DAY);
  await t.send(FREELANCER, "refundClient", id); // freelancer menyerah
  assert.deepEqual(paid(await t.order(id)), [0, 1000, 0]);
});

test("opsi: permintaan tampil ke penjual, diterima, lalu dipakai", async () => {
  const id = await t.active();
  const { deadline } = await t.order(id);
  const terms = [16_000n, 20_000_000n, BigInt(deadline + 3 * DAY)];
  await t.sendOption(FREELANCER, "requestOption", id, ...terms);
  await t.api.indexer.tick();
  const list = async (index: number) => (await t.api.call(index, "GET", "/options")).json() as any[];
  const found = (await list(SELLER)).find((o) => o.id === id);
  assert.equal(found.notional, "950000000");
  assert.ok(!("deliverable" in found) && !("client" in found)); // isi kesepakatan tidak bocor
  assert.ok(!(await list(CLIENT)).some((o) => o.id === id));
  assert.ok(!(await list(FREELANCER)).some((o) => o.id === id));

  await t.sendOption(SELLER, "acceptOption", id, ...terms);
  await t.send(CLIENT, "confirmCompletion", id, 5);
  await t.sendOption(FREELANCER, "exercise", id, 950_000_000n);
  const order = await t.order(id);
  assert.equal(order.option.status, "Exercised");
  assert.ok(!(await list(SELLER)).some((o) => o.id === id));
  const mine = (await t.api.call(SELLER, "GET", "/options/mine")).json();
  assert.equal(mine[0].id, id);
  const texts = (await t.api.call(SELLER, "GET", "/notifications")).json().map((n: any) => n.text);
  assert.ok(texts.some((x: string) => x.includes(`used the option for Order #${id}`)));
  assert.deepEqual((await t.api.call(STRANGER, "GET", "/options/mine")).json(), []);
});

test("opsi: refund penuh membuat keeper mengembalikan rupiah penjual", async () => {
  const { id } = await t.covered(14);
  await t.send(FREELANCER, "refundClient", id);
  await t.api.indexer.tick();
  await t.api.keeper.tick();
  const { option } = await t.order(id);
  assert.deepEqual([option.status, option.locked], ["Released", "0"]);
});

test("opsi: bayaran sebagian membebaskan kelebihan, sisanya kembali setelah berakhir", async () => {
  const { id } = await t.covered(14);
  await t.send(FREELANCER, "submitWork", id, NOTE);
  await t.send(CLIENT, "rejectWork", id, NOTE);
  await t.send(FREELANCER, "proposeSettlement", id, 600_000_000n);
  await t.send(CLIENT, "acceptSettlement", id, 600_000_000n);
  await t.api.indexer.tick();
  await t.api.keeper.tick();
  let { option } = await t.order(id);
  assert.deepEqual([option.status, option.notional, option.locked], ["Active", "570000000", "912000000"]);
  await t.warp(15 * DAY + 5);
  await t.api.keeper.tick();
  ({ option } = await t.order(id));
  assert.equal(option.status, "Released");
});

test("backend dinyalakan ulang: status dan rating terbaca lagi, event tidak dobel", async () => {
  await t.api.indexer.tick();
  const url = `/freelancers/${(await t.api.call(FREELANCER, "GET", "/me")).json().wallet}`;
  const old = (await t.api.call(null, "GET", url)).json();
  assert.equal(old.stats.completed, 3);
  assert.equal(old.stats.refunded, 3);
  assert.equal(old.stats.rating, 11 / 3);

  const fresh = await t.node();
  await fresh.indexer.tick();
  assert.deepEqual((await fresh.call(null, "GET", url)).json().stats, old.stats);
  const count = (await fresh.store.listNotifications(old.wallet)).length;
  await fresh.store.applyBlocks([], [], [], 0n); // paksa baca ulang dari awal
  await fresh.indexer.tick();
  assert.equal((await fresh.store.listNotifications(old.wallet)).length, count);
  await fresh.app.close();
});
