import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { createWalletClient, http } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { hashTerms, payout, Vaultix, VaultixApi, type Deployment } from "../src/index.ts";

// The backend tests already know how to start a local chain with the contracts, so they are used here too.
const PORT = 8611;
const SITE = `http://localhost:${PORT}`;
process.env.WEB_ORIGIN = SITE;
const { setup, CLIENT, FREELANCER, SELLER } = await import("../../backend/test/helpers.ts");
const { ANVIL_MNEMONIC } = await import("../../backend/src/config.ts");
const account = (index: number) => mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: index });

let t: Awaited<ReturnType<typeof setup>>;
let deployment: Deployment;
const server = createServer((request, response) => {
  request.url = request.url!.replace(/^\/api/, "");
  t.api.app.routing(request, response);
});
before(async () => {
  t = await setup(8605);
  await t.api.app.ready();
  await new Promise<void>((resolve) => server.listen(PORT, resolve));
  const { chainId, rpcUrl, escrow, options, token, rupiah } = t.config;
  deployment = { chainId, rpcUrl, escrow, options, token, rupiah };
});
after(async () => {
  server.close();
  server.closeAllConnections();
  await t.close();
});

const user = (index: number) => {
  const wallet = createWalletClient({ account: account(index), transport: http(deployment.rpcUrl) });
  return { wallet, address: account(index).address, vaultix: new Vaultix({ deployment, wallet }), api: new VaultixApi(SITE) };
};

test("a full order with a rate option, from agreement to payment", async () => {
  const [freelancer, client, seller] = [user(FREELANCER), user(CLIENT), user(SELLER)];
  await Promise.all([freelancer.api.signIn(freelancer.wallet), client.api.signIn(client.wallet)]);
  const price = 1_000_000_000n;
  const agreement = await freelancer.api.createAgreement({ client: client.address, category: "Design", deliverable: "Logo", price, duration: 86_400 });
  assert.equal(hashTerms(agreement.termsJson), agreement.termsHash);

  const id = await freelancer.vaultix.getCreatedOrderId(await freelancer.vaultix.execute("createOrder", [client.address, price, 86_400n, agreement.termsHash]));
  await assert.rejects(client.vaultix.execute("fundOrder", [BigInt(id), `0x${"11".repeat(32)}`]), { code: "InvalidTerms" });
  await client.vaultix.execute("fundOrder", [BigInt(id), agreement.termsHash]);
  let order = (await client.vaultix.getOrder(id))!;
  assert.equal(order.status, "Active");
  assert.deepEqual(await client.vaultix.listOrders(client.address), [order]);

  const terms = [BigInt(id), 16_001n, 20_000_000n, BigInt(order.deadline + 3 * 86_400)] as const;
  await freelancer.vaultix.execute("requestOption", terms);
  await seller.vaultix.execute("acceptOption", terms);
  const option = (await seller.vaultix.getOption(id))!;
  assert.deepEqual([option.status, option.notional, option.locked], ["Active", 950_000_000n, (950_000_000n * 16_001n) / 10_000n]);

  await t.api.indexer.tick();
  const { hash } = await freelancer.api.addEvidence(id, "https://example.com/logo.zip");
  await freelancer.vaultix.execute("submitWork", [BigInt(id), hash]);
  assert.equal((await client.api.getOrder(id)).agreement.deliverable, "Logo");
  await assert.rejects(seller.api.getOrder(id), /Sign in first/);
  await assert.rejects(freelancer.vaultix.execute("confirmCompletion", [BigInt(id), 5]), { code: "Unauthorized" });
  await client.vaultix.execute("confirmCompletion", [BigInt(id), 5]);

  order = (await client.vaultix.getOrder(id))!;
  assert.equal(order.paidToFreelancer, payout({ price, outcome: "accepted", feeBps: order.feeBps }).freelancer);
  assert.deepEqual([order.status, order.stars, await client.vaultix.getNextSteps(order)], ["Completed", 5, []]);
  await freelancer.vaultix.execute("exercise", [BigInt(id), 950_000_000n]);
  assert.equal((await freelancer.vaultix.getOption(id))!.status, "Exercised");
});

test("a dispute: only the other side can accept a proposal", async () => {
  const [freelancer, client] = [user(FREELANCER), user(CLIENT)];
  const termsHash = hashTerms("dispute");
  const id = BigInt(await freelancer.vaultix.getCreatedOrderId(await freelancer.vaultix.execute("createOrder", [client.address, 1_000_000_000n, 86_400n, termsHash])));
  await client.vaultix.execute("fundOrder", [id, termsHash]);
  await freelancer.vaultix.execute("submitWork", [id, `0x${"00".repeat(32)}`]);
  await client.vaultix.execute("rejectWork", [id, `0x${"00".repeat(32)}`]);
  const order = (await client.vaultix.getOrder(Number(id)))!;
  assert.ok(!(await client.vaultix.getNextSteps(order)).some((s) => s.action === "acceptSettlement"));
  await freelancer.vaultix.execute("proposeSettlement", [id, 600_000_000n]);
  assert.deepEqual((await client.vaultix.getNextSteps(order)).find((s) => s.action === "acceptSettlement")!.by, ["client"]);
  await client.vaultix.execute("acceptSettlement", [id, 600_000_000n]);
  assert.equal((await client.vaultix.getOrder(Number(id)))!.paidToFreelancer, 570_000_000n);
});

test("reading and preparing need no wallet", async () => {
  const reader = new Vaultix({ deployment });
  assert.deepEqual([await reader.getOrder(999), await reader.getOption(999), await reader.getOrder(Number.NaN)], [null, null, null]);
  assert.equal((await reader.getProtocol()).feeBps, 500);
  const prepared = reader.prepare("claimRefund", [1n]);
  assert.deepEqual([prepared.to, prepared.value, prepared.data.length], [deployment.escrow, "0", 74]);
  await assert.rejects(reader.execute("claimRefund", [1n]), /Pass a wallet/);
  const api = new VaultixApi(SITE);
  assert.ok((await api.listFreelancers("Design")).every((f) => !("contact" in f)));
});
