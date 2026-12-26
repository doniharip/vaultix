import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { account } from "../scripts/local.ts";
import { fetchRate } from "../src/rate.ts";
import { DEMO } from "../src/seed.ts";
import { ARBITER, CLIENT, FREELANCER, FREELANCER_B, STRANGER, setup } from "./helpers.ts";

let t: Awaited<ReturnType<typeof setup>>;
before(async () => void (t = await setup(8602)));
after(() => t.close());

const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(32)]);

test("login menolak nonce ulang, nonce karangan, dan data yang tidak cocok", async () => {
  const good = await t.api.siwe(STRANGER);
  assert.equal((await t.api.verify(good)).statusCode, 200);
  assert.equal((await t.api.verify(good)).statusCode, 401);
  const bad = [
    { nonce: "nonce12345678" },
    { domain: "situs-palsu.test" },
    { uri: "http://situs-palsu.test" },
    { chainId: 1 },
    { expirationTime: new Date(Date.now() - 1_000) },
  ];
  for (const override of bad) {
    const response = await t.api.verify(await t.api.siwe(STRANGER, override));
    assert.equal(response.statusCode, 401, JSON.stringify(override));
  }
  const { message } = await t.api.siwe(CLIENT);
  const signature = await account(STRANGER).signMessage({ message });
  assert.equal((await t.api.verify({ message, signature })).statusCode, 401);
});

test("nonce kedaluwarsa ditolak", async () => {
  const { store } = t.api;
  await store.addNonce("kedaluwarsa", Date.now() - 1);
  assert.equal(await store.consumeNonce("kedaluwarsa"), false);
});

test("cookie sesi httpOnly, logout mematikan sesi, dan origin asing ditolak", async () => {
  const login = await t.api.verify(await t.api.siwe(STRANGER));
  const header = login.headers["set-cookie"]!.toString();
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Lax/);
  const headers = { cookie: header.split(";")[0]! };
  const evil = await t.api.app.inject({
    method: "POST",
    url: "/auth/logout",
    headers: { ...headers, origin: "http://situs-palsu.test" },
  });
  assert.equal(evil.statusCode, 403);
  assert.equal((await t.api.app.inject({ url: "/me", headers })).statusCode, 200);
  await t.api.app.inject({ method: "POST", url: "/auth/logout", headers });
  assert.equal((await t.api.app.inject({ url: "/me", headers })).statusCode, 401);
});

test("kontak hanya untuk pengguna yang masuk dan tidak bocor di profil publik", async () => {
  const url = `/freelancers/${DEMO.freelancerA}`;
  assert.equal((await t.api.call(null, "GET", `${url}/contact`)).statusCode, 401);
  assert.equal((await t.api.call(CLIENT, "GET", `${url}/contact`)).json().whatsapp, "620000000002");
  for (const path of [url, "/freelancers"]) {
    const response = await t.api.call(null, "GET", path);
    assert.equal(response.statusCode, 200);
    assert.ok(!response.body.includes("620000000002"));
  }
  const filtered = (await t.api.call(null, "GET", `/freelancers?category=${encodeURIComponent("Marketing")}`)).json();
  assert.deepEqual(filtered.map((u: any) => u.wallet), [DEMO.freelancerB]);
});

test("kesepakatan memeriksa peran dan batas kontrak", async () => {
  const good = {
    client: DEMO.client, category: "Design", deliverable: "Logo toko", notes: "",
    price: "10000000", duration: 3_600,
  };
  const post = async (index: number, change: object = {}) =>
    (await t.api.call(index, "POST", "/agreements", { ...good, ...change })).statusCode;
  assert.equal(await post(FREELANCER), 200);
  assert.equal(await post(CLIENT, { client: DEMO.freelancerA }), 403); // bukan freelancer
  const bad = [
    { client: DEMO.freelancerA }, // diri sendiri
    { client: DEMO.arbiter },
    { client: account(12).address }, // belum terdaftar
    { price: "999999" },
    { price: "-5" },
    { duration: 3_599 },
    { duration: 90 * 86_400 + 1 },
    { category: "Lainnya" },
  ];
  for (const change of bad) assert.equal(await post(FREELANCER, change), 400, JSON.stringify(change));
});

test("order orang lain tidak terlihat, dan order dengan nilai berbeda diabaikan", async () => {
  const id = await t.active();
  await t.api.indexer.tick();
  for (const index of [FREELANCER_B, STRANGER, ARBITER])
    for (const path of ["", "/evidence"])
      assert.equal((await t.api.call(index, "GET", `/orders/${id}${path}`)).statusCode, 404);
  assert.equal((await t.api.call(null, "GET", `/orders/${id}`)).statusCode, 401);

  // Freelancer memakai hash kesepakatan, tetapi menaruh harga lebih tinggi di blockchain.
  const agreement = (
    await t.api.call(FREELANCER, "POST", "/agreements", {
      client: DEMO.client, category: "Design", deliverable: "Harga 10", notes: "",
      price: "10000000", duration: 3_600,
    })
  ).json();
  await t.send(FREELANCER, "createOrder", DEMO.client, 90_000_000n, 3_600n, agreement.termsHash);
  await t.api.indexer.tick();
  const { orders } = (await t.api.call(CLIENT, "GET", "/orders")).json();
  assert.ok(orders.some((o: any) => o.id === id));
  assert.ok(!orders.some((o: any) => o.id === id + 1));
  assert.equal((await t.api.call(CLIENT, "GET", `/orders/${id + 1}`)).statusCode, 404);
});

test("bukti: jenis file diperiksa dari isinya dan aksesnya terbatas", async () => {
  const id = await t.active();
  await t.api.indexer.tick();
  const url = `/orders/${id}/evidence`;
  const uploaded = await t.api.call(CLIENT, "POST", url, PNG, "image/png");
  assert.equal(uploaded.statusCode, 200);
  assert.equal((await t.api.call(CLIENT, "POST", url, Buffer.from("<script>"), "image/png")).statusCode, 415);
  assert.equal((await t.api.call(CLIENT, "POST", url, Buffer.alloc(5 * 1024 * 1024 + 1), "image/png")).statusCode, 413);
  assert.equal((await t.api.call(STRANGER, "POST", url, PNG, "image/png")).statusCode, 404);

  const file = `/evidence/${uploaded.json().id}`;
  const download = await t.api.call(FREELANCER, "GET", file);
  assert.equal(download.headers["content-type"], "image/png");
  assert.equal(download.headers["x-content-type-options"], "nosniff");
  assert.deepEqual(download.rawPayload, PNG);
  assert.equal((await t.api.call(STRANGER, "GET", file)).statusCode, 404);
  for (let i = 0; i < 9; i++) await t.api.call(CLIENT, "POST", url, PNG, "image/png");
  assert.equal((await t.api.call(CLIENT, "POST", url, PNG, "image/png")).statusCode, 409);
});

test("halaman arbiter dan notifikasi dibatasi pemiliknya", async () => {
  assert.equal((await t.api.call(CLIENT, "GET", "/arbiter/disputes")).statusCode, 403);
  assert.equal((await t.api.call(ARBITER, "GET", "/arbiter/disputes")).statusCode, 200);
  assert.equal((await t.api.call(ARBITER, "GET", "/me")).json().isArbiter, true);
  const [mine] = (await t.api.call(CLIENT, "GET", "/notifications")).json();
  assert.equal((await t.api.call(FREELANCER, "PATCH", `/notifications/${mine.id}`)).statusCode, 404);
  assert.equal((await t.api.call(CLIENT, "PATCH", `/notifications/${mine.id}`)).statusCode, 200);
});

test("profil divalidasi", async () => {
  const good = { name: "Baru", bio: "", isFreelancer: true, isSeller: false, skills: [], portfolio: "", contact: { whatsapp: "620000000009", other: "" } };
  const patch = async (change: object) => (await t.api.call(STRANGER, "PATCH", "/me", { ...good, ...change })).statusCode;
  assert.equal(await patch({}), 200);
  assert.equal(await patch({ name: " " }), 400);
  assert.equal(await patch({ contact: { whatsapp: "abc", other: "" } }), 400);
  assert.equal(await patch({ contact: { whatsapp: "", other: "" } }), 400);
  assert.equal(await patch({ skills: [{ skill: "Lainnya", detail: "x" }] }), 400);
  assert.equal(await patch({ portfolio: "javascript:alert(1)" }), 400);
  assert.equal(await patch({ portfolio: "https://contoh.test/karya" }), 200);
});

test("kurs demo hanya angka tampilan dan perlu login", async () => {
  assert.equal((await t.api.call(null, "GET", "/config")).json().rate, 16_000);
  assert.equal((await t.api.call(null, "POST", "/rate", { rate: 15_000 })).statusCode, 401);
  assert.equal((await t.api.call(CLIENT, "POST", "/rate", { rate: 1 })).statusCode, 400);
  assert.equal((await t.api.call(CLIENT, "POST", "/rate", { rate: 15_000 })).statusCode, 200);
  assert.equal((await t.api.call(null, "GET", "/rate")).json().rate, 15_000);
});

test("status menunjukkan blok yang sudah disalin", async () => {
  await t.api.indexer.tick();
  const head = Number(await t.test.getBlockNumber({ cacheTime: 0 }));
  assert.equal((await t.api.call(null, "GET", "/status")).json().block, head);
});

test("kurs dari API publik diperiksa sebelum dipakai", async () => {
  const answers: Record<string, string> = { "/ok": '{"rates":{"IDR":18429.4}}', "/kosong": "{}", "/aneh": '{"rates":{"IDR":1.2}}' };
  const server = createServer((request, response) => {
    const answer = answers[request.url!];
    response.writeHead(answer ? 200 : 500).end(answer);
  }).listen(8699, "127.0.0.1");
  try {
    assert.equal(await fetchRate("http://127.0.0.1:8699/ok"), 18_429);
    for (const path of ["kosong", "aneh", "mati"]) await assert.rejects(fetchRate(`http://127.0.0.1:8699/${path}`));
  } finally {
    server.close();
  }
});
