import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { CLIENT, FREELANCER, NOTE, setup } from "./helpers.ts";
import { account } from "../scripts/local.ts";
import { createSiweMessage } from "viem/siwe";

const ORIGIN = "http://localhost:3000";
let t: Awaited<ReturnType<typeof setup>>;
let handle: typeof import("../src/serverless.ts").handle;
let open: typeof import("../src/serverless.ts").open;
const tasks: Promise<unknown>[] = [];

before(async () => {
  t = await setup(8604);
  Object.assign(t.config, { dataDir: await mkdtemp(join(tmpdir(), "vaultix-")), rateUrl: "data:application/json,{\"rates\":{\"IDR\":18429}}" });
  Object.assign((await import("../src/config.ts")).config, t.config);
  ({ handle, open } = await import("../src/serverless.ts"));
});
after(async () => {
  await Promise.all(tasks);
  await (await open()).db.close();
  await t.close();
});

const request = (path: string, init: RequestInit = {}) =>
  handle(new Request(`${ORIGIN}/api${path}`, init), (task) => void tasks.push(task));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function login(index: number) {
  const { nonce } = (await (await request("/auth/nonce", { method: "POST" })).json()) as { nonce: string };
  const message = createSiweMessage({
    address: account(index).address, chainId: 31337, domain: "localhost:3000", uri: ORIGIN, version: "1", nonce,
  });
  const reply = await request("/auth/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature: await account(index).signMessage({ message }) }),
  });
  assert.equal(reply.status, 200);
  const [cookie] = reply.headers.getSetCookie();
  assert.match(cookie!, /HttpOnly/);
  return cookie!.split(";")[0]!;
}

test("tanpa jadwal: permintaan biasa mengindeks order, dan keeper membayar setelah klien diam", async () => {
  const cookie = await login(FREELANCER);
  const post = (path: string, body: BodyInit, type = "application/json") =>
    request(path, { method: "POST", headers: { cookie, "content-type": type, origin: ORIGIN }, body });
  for (const session of [cookie, await login(CLIENT)]) {
    const saved = await request("/me", {
      method: "PATCH",
      headers: { cookie: session, "content-type": "application/json" },
      body: JSON.stringify({ name: "Sari", bio: "", isFreelancer: true, isSeller: false, skills: [{ skill: "Design", detail: "Logo" }], portfolio: "", contact: { whatsapp: "081234567890", other: "" } }),
    });
    assert.equal(saved.status, 200, await saved.text());
  }

  const agreement = await post("/agreements", JSON.stringify({
    client: account(CLIENT).address, category: "Design", deliverable: "Logo", notes: "", price: "1000000000", duration: 86_400,
  }));
  assert.equal(agreement.status, 200, await agreement.clone().text());
  const { termsHash } = (await agreement.json()) as { termsHash: string };
  await t.send(FREELANCER, "createOrder", account(CLIENT).address, 1_000_000_000n, 86_400n, termsHash);
  await t.send(CLIENT, "fundOrder", 1, termsHash);
  await t.send(FREELANCER, "submitWork", 1, NOTE);
  const read = async () => (await request("/orders/1", { headers: { cookie } })).json() as Promise<any>;
  assert.equal((await read()).status, "Submitted");
  assert.equal(((await (await request("/config")).json()) as any).rate, 18_429);

  const png = new Uint8Array(4 * 1024 * 1024);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const uploaded = await post("/orders/1/evidence", png, "image/png");
  assert.equal(uploaded.status, 200);
  const { id } = (await uploaded.json()) as { id: string };
  const image = await request(`/evidence/${id}`, { headers: { cookie } });
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()).equals(Buffer.from(png)), true);

  await Promise.all(tasks);
  await t.warp(48 * 3_600 + 5);
  // Keeper paling sering sekali per menit, jadi catatan waktunya dimundurkan daripada menunggu.
  const now = Date.now;
  Date.now = () => now() + 61_000;
  try {
    await request("/status");
    await Promise.all(tasks);
    await pause(1_600);
    assert.equal((await read()).status, "Completed");
  } finally {
    Date.now = now;
  }
});

test("tanpa jadwal: alamat, login, dan asal halaman tetap diperiksa", async () => {
  assert.equal((await request("/me")).status, 401);
  assert.equal((await request("/tidak-ada")).status, 404);
  assert.equal((await request("/auth/nonce", { method: "POST", headers: { origin: "https://evil.example" } })).status, 403);
});

test("dua salinan backend yang mengindeks bersamaan tidak saling menimpa", async () => {
  const id = await t.active();
  await t.send(FREELANCER, "submitWork", id, NOTE);
  const copy = await t.node(t.api.db);
  for (let i = 0; i < 5; i++) {
    await Promise.all([t.api.indexer.tick(), copy.indexer.tick()]);
    if (i === 2) await t.send(CLIENT, "confirmCompletion", id, 5);
  }
  assert.equal((await t.api.store.getOrder(id))!.status, "Completed");
  const names = (await t.api.store.listEvents(id)).map((e) => e.name);
  assert.equal(new Set(names).size, names.length);
});
