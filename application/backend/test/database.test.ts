import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import type { Address, Hex } from "viem";
import { createAgreement } from "../src/agreement.ts";
import { openDb } from "../src/db.ts";
import { notification } from "../src/notification.ts";
import { Store } from "../src/store.ts";
import type { ChainEvent, Option, Order, User } from "../src/types.ts";

const A = "0x90F79bf6EB2c4f870365E785982E1f101E93b906" as Address;
const B = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" as Address;
const HASH = `0x${"ab".repeat(32)}` as Hex;
const HUGE = 2n ** 128n - 1n; // nilai terbesar yang bisa disimpan kontrak

const user: User = {
  wallet: A, name: "Sari'; DROP TABLE users;--", bio: "Halo 👋", isFreelancer: true, isSeller: false,
  skills: [{ skill: "Design", detail: 'Logo "besar"' }], portfolio: "", contact: { whatsapp: "", other: "Telegram: @sari" },
};
const agreement = createAgreement(
  { freelancer: A, client: B, category: "Design", deliverable: "Poster", notes: "baris\nbaru", price: HUGE, duration: 86_400 },
  { chainId: 31337, escrow: A },
);
const order: Order = {
  id: 1, freelancer: A, client: B, price: HUGE, paidToFreelancer: 0n, duration: 86_400, feeBps: 500, status: "Active", stars: 0,
  fundBy: 1, deadline: 4_000_000_000, reviewDeadline: 0, disputedAt: 0, endedAt: 0, termsHash: agreement.termsHash,
};
const option: Option = {
  id: 1, freelancer: A, seller: B, status: "Active", strike: 16_000n, premium: 1n, notional: HUGE, locked: HUGE * 16_000n,
  expiry: 4_000_000_000, pendingExpiry: 0, pendingPremium: 0n,
};
const event: ChainEvent = { key: `${HASH}:0`, orderId: 1, name: "OrderFunded", args: { id: 1n, price: HUGE }, txHash: HASH, block: 7n };
const picture = { id: "e1", orderId: 1, uploader: A, mime: "image/png", hash: HASH, data: Buffer.from([0, 255, 137, 80, 0]), createdAt: 5 };

async function write(store: Store) {
  await store.bindDeployment("satu");
  await store.saveUser(user);
  await store.addUser(A); // masuk lagi tidak boleh mengosongkan profil
  await store.addSession("rahasia", A, Date.now() + 60_000);
  await store.addSession("basi", B, Date.now() - 1);
  await store.addNonce("n1", Date.now() + 60_000);
  assert.deepEqual([await store.consumeNonce("n1"), await store.consumeNonce("n1")], [true, false]);
  await store.addAgreement(agreement);
  assert.deepEqual([await store.addReview(agreement.id, "Bagus"), await store.addReview(agreement.id, "Diubah")], [true, false]);
  await store.applyBlocks([order], [option], [event], { block: 7n, hash: HASH });
  await store.applyBlocks([{ ...order, status: "Submitted" }], [], [event], { block: 9n, hash: HASH });
  await store.addEvidence(picture);
  await store.setReason(1, "Satu file hilang", HASH);
  await store.addNotification(notification("x", A, 1, "Pesan"));
  await store.addNotification(notification("x", A, 1, "Pesan"));
}

async function read(store: Store) {
  await store.bindDeployment("satu");
  await assert.rejects(store.bindDeployment("dua"), /another contract deployment/);
  assert.deepEqual(await store.getUser(A), user);
  assert.deepEqual([await store.getSession("rahasia"), await store.getSession("basi")], [A, undefined]);
  assert.deepEqual(await store.getAgreement(agreement.id), agreement);
  assert.equal(await store.getReview(agreement.id), "Bagus");
  assert.deepEqual(await store.listOrders(), [{ ...order, status: "Submitted" }]);
  assert.deepEqual(await store.getOption(1), option);
  assert.deepEqual(await store.listEvents(1), [{ ...event, args: { id: "1", price: HUGE.toString() } }]);
  assert.deepEqual(await store.getCursor(), { block: 9n, hash: HASH });
  assert.deepEqual(await store.listEvidence(1), [picture]);
  assert.equal(await store.getReason(1, HASH), "Satu file hilang");
  assert.equal((await store.listNotifications(A)).length, 1);
  assert.equal(await store.getOrder(Number.NaN), undefined);
  // Potongan blok yang gagal di tengah tidak boleh tersimpan sebagian.
  await assert.rejects(store.applyBlocks([{ ...order, status: "Completed" }], [], [{ ...event, key: "k", txHash: null as never }], { block: 10n, hash: HASH }));
  // Salinan backend yang tertinggal tidak boleh menimpa data yang lebih baru.
  for (const previous of [null, 7n]) assert.equal(await store.applyBlocks([{ ...order, status: "Active" }], [], [], { block: 8n, hash: HASH }, previous), false);
  assert.deepEqual([(await store.getOrder(1))!.status, (await store.getCursor())!.block], ["Submitted", 9n]);
  assert.deepEqual([await store.claim("uji", 60_000), await store.claim("uji", 60_000), await store.claim("uji", -1)], [true, false, true]);
}

test("database lokal: semua data sama setelah ditutup dan dibuka lagi", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vaultix-"));
  try {
    for (const step of [write, read]) {
      const db = await openDb({ dir: join(dir, "db") });
      await step(new Store(db)).finally(() => db.close());
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("database server: data yang sama lewat koneksi PostgreSQL biasa", async () => {
  const pg = await PGlite.create();
  const server = new PGLiteSocketServer({ db: pg, port: 0, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  try {
    for (const step of [write, read]) {
      const db = await openDb({ url: `postgresql://postgres@${server.getServerConn()}/postgres` });
      await step(new Store(db)).finally(() => db.close());
    }
  } finally {
    await server.stop();
    await pg.close();
  }
});
