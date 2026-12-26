import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRate, formatRupiah, formatUsdc, nextSteps, parseUsdc, payout, type Order } from "../src/index.ts";

const usdc = parseUsdc;
const DAY = 86_400;

test("payout follows the numbers of the contract tests", () => {
  const price = usdc("1,000");
  assert.deepEqual(payout({ price, outcome: "accepted" }), { freelancer: usdc("950"), client: 0n, fee: usdc("50") });
  assert.deepEqual(payout({ price, outcome: "refunded" }), { freelancer: 0n, client: price, fee: 0n });
  assert.deepEqual(payout({ price, outcome: "settled", toFreelancer: usdc("600") }), { freelancer: usdc("570"), client: usdc("400"), fee: usdc("30") });
  assert.deepEqual(payout({ price, outcome: "arbiter", toFreelancer: usdc("600") }), { freelancer: usdc("600"), client: usdc("400"), fee: 0n });
  assert.deepEqual(payout({ price, outcome: "arbiter-timeout" }), { freelancer: usdc("500"), client: usdc("500"), fee: 0n });
  assert.throws(() => payout({ price, outcome: "settled" }), /toFreelancer/);
  assert.throws(() => payout({ price, outcome: "arbiter", toFreelancer: price + 1n }), /between/);
});

test("a locked rate helps when the market falls and does not hurt when it rises", () => {
  const amount = usdc("950");
  const fallen = compareRate({ usdc: amount, strike: 16_000n, market: 15_000n });
  assert.deepEqual([formatRupiah(fallen.atMarket), formatRupiah(fallen.withOption), fallen.bestMove], ["Rp14,250,000", "Rp15,200,000", "swap"]);
  const risen = compareRate({ usdc: amount, strike: 16_000n, market: 17_000n });
  assert.deepEqual([risen.gain, risen.bestMove], [0n, "sell"]);
});

test("amounts are read and written without guessing", () => {
  assert.equal(formatUsdc(usdc("12,345.5")), "12,345.5 USDC");
  for (const bad of ["1,5", "", "-1", "1.1234567", "1e3"]) assert.throws(() => usdc(bad));
});

test("next steps respect every time limit", () => {
  const order: Order = {
    id: 1, status: "Active", freelancer: "0x1", client: "0x2", price: 1n, paidToFreelancer: 0n, feeBps: 500, duration: DAY,
    fundBy: 100, deadline: 1_000, reviewDeadline: 0, disputedAt: 0, endedAt: 0, stars: 0, termsHash: "0x",
  };
  const at = (now: number, change: Partial<Order> = {}) => nextSteps({ ...order, ...change }, now, 2 * DAY).map((s) => `${s.action}:${s.by.join("+")}`);
  assert.ok(at(1_000).includes("submitWork:freelancer") && !at(1_000).some((s) => s.startsWith("claimRefund")));
  assert.ok(at(1_001).includes("claimRefund:client") && !at(1_001).includes("submitWork:freelancer"));
  assert.ok(at(1_001 + 2 * DAY).includes("claimRefund:anyone"));
  const review = { status: "Submitted", reviewDeadline: 5_000 } as const;
  assert.ok(at(5_000, review).includes("rejectWork:client") && !at(5_000, review).includes("claimAfterReview:anyone"));
  assert.ok(at(5_001, review).includes("claimAfterReview:anyone") && !at(5_001, review).includes("rejectWork:client"));
  const dispute = { status: "Disputed", disputedAt: 10 } as const;
  assert.ok(!at(10 + 2 * DAY, dispute).includes("resolveDispute:arbiter") && at(11 + 2 * DAY, dispute).includes("resolveDispute:arbiter"));
  assert.ok(at(11 + 9 * DAY, dispute).includes("resolveByTimeout:anyone") && !at(11 + 9 * DAY, dispute).includes("resolveDispute:arbiter"));
  assert.deepEqual(at(20 + 14 * DAY, { status: "Refunded", endedAt: 20 }), ["rateOrder:client"]);
  assert.deepEqual(at(21 + 14 * DAY, { status: "Refunded", endedAt: 20 }), []);
});
