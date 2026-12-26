import { formatUnits, parseUnits, type Address, type Hex } from "viem";

/** Same order as the Status enum in VaultixEscrow.sol. */
export const ORDER_STATUS = ["None", "Created", "Active", "Submitted", "Disputed", "Cancelled", "Completed", "Refunded", "Settled", "Resolved"] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
/** Same order as the Status enum in VaultixOptions.sol. */
export const OPTION_STATUS = ["None", "Requested", "Active", "Cancelled", "Exercised", "Released"] as const;
export type OptionStatus = (typeof OPTION_STATUS)[number];

const HOUR = 3_600;
const DAY = 24 * HOUR;
/** Constants of the contracts, in seconds. */
export const LIMITS = {
  minPrice: 1_000_000n,
  minDuration: HOUR,
  maxDuration: 90 * DAY,
  fundingWindow: 48 * HOUR,
  reviewWindow: 48 * HOUR,
  lateWindow: 48 * HOUR,
  arbiterWindow: 7 * DAY,
  ratingWindow: 14 * DAY,
  /** An option has to end at least this long after the deadline. */
  optionBuffer: 3 * DAY,
  maxOptionTerm: 120 * DAY,
} as const;

/** Times are Unix seconds, and 0 when they do not apply yet. Amounts are in the smallest unit. */
export interface Order {
  id: number;
  status: OrderStatus;
  freelancer: Address;
  client: Address;
  price: bigint;
  paidToFreelancer: bigint;
  feeBps: number;
  duration: number;
  fundBy: number;
  deadline: number;
  reviewDeadline: number;
  disputedAt: number;
  endedAt: number;
  stars: number;
  termsHash: Hex;
}

export interface Option {
  /** The same as the order id. */
  id: number;
  status: OptionStatus;
  freelancer: Address;
  seller: Address;
  /** Whole rupiah per 1 USDC. */
  strike: bigint;
  premium: bigint;
  /** USDC that can be swapped. */
  notional: bigint;
  /** Rupiah that is still locked. */
  locked: bigint;
  expiry: number;
  pendingExpiry: number;
  pendingPremium: bigint;
}

/** "1,000" or "99.5" to the smallest unit of USDC. */
export function parseUsdc(value: string) {
  const text = value.trim();
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,6})?$/.test(text)) throw new Error("Enter a valid USDC amount, such as 100 or 99.5");
  return parseUnits(text.replaceAll(",", ""), 6);
}
const grouped = (text: string) => {
  const [whole, decimals] = text.split(".");
  return whole!.replace(/\B(?=(\d{3})+$)/g, ",") + (decimals ? `.${decimals}` : "");
};
export const formatUsdc = (amount: bigint) => `${grouped(formatUnits(amount, 6))} USDC`;
export const formatRupiah = (amount: bigint) => `Rp${grouped(formatUnits(amount, 2))}`;

export type Outcome = "accepted" | "refunded" | "settled" | "arbiter" | "arbiter-timeout";

/**
 * Who receives what when an order ends. `toFreelancer` is their part of the price before the fee, and is only needed when
 * both sides settle or the arbiter decides. The fee is only taken from what the freelancer earns, and never after a dispute
 * that the arbiter had to close.
 */
export function payout({ price, outcome, toFreelancer, feeBps = 500 }: { price: bigint; outcome: Outcome; toFreelancer?: bigint; feeBps?: number }) {
  if (price < 0n) throw new Error("The price cannot be negative");
  let share: bigint;
  if (outcome === "accepted") share = price;
  else if (outcome === "refunded") share = 0n;
  else if (outcome === "arbiter-timeout") share = price / 2n;
  else {
    if (toFreelancer === undefined) throw new Error(`"toFreelancer" is needed for the outcome "${outcome}"`);
    if (toFreelancer < 0n || toFreelancer > price) throw new Error("The part for the freelancer has to be between 0 and the price");
    share = toFreelancer;
  }
  const charged = outcome === "accepted" || outcome === "settled";
  const fee = charged ? (share * BigInt(feeBps)) / 10_000n : 0n;
  return { freelancer: share - fee, client: price - share, fee };
}

/** USDC to rupiah at a rate in whole rupiah per 1 USDC, rounded down like the contract does. */
export const toRupiah = (usdc: bigint, rate: bigint) => (usdc * rate) / 10_000n;

/** What an amount is worth with and without a locked rate. The rates are whole rupiah per 1 USDC. */
export function compareRate({ usdc, strike, market }: { usdc: bigint; strike: bigint; market: bigint }) {
  const atMarket = toRupiah(usdc, market);
  const withOption = toRupiah(usdc, strike > market ? strike : market);
  return { atMarket, withOption, gain: withOption - atMarket, bestMove: strike > market ? ("swap" as const) : strike < market ? ("sell" as const) : ("either" as const) };
}

export type Role = "client" | "freelancer" | "arbiter" | "anyone";
export interface Step {
  /** The contract function to call. */
  action: string;
  by: Role[];
  /** Last moment it works, or null when there is no limit. */
  until: number | null;
  text: string;
}

/**
 * Everything that can be done with an order at `now`. The contract compares with the time of the block, so use the time of
 * the latest block near a limit.
 */
export function nextSteps(order: Order, now: number, negotiationWindow: number): Step[] {
  const steps: Step[] = [];
  const add = (action: string, by: Role[], until: number | null, text: string) => {
    if (until === null || now <= until) steps.push({ action, by, until, text });
  };
  const both: Role[] = ["client", "freelancer"];
  const lateEnd = order.deadline + LIMITS.lateWindow;
  const arbiterOpens = order.disputedAt + negotiationWindow;
  const arbiterEnds = arbiterOpens + LIMITS.arbiterWindow;
  switch (order.status) {
    case "Created":
      add("fundOrder", ["client"], order.fundBy, "Check the agreement and deposit the full price.");
      add("cancelOrder", ["freelancer"], null, "Withdraw the order. Nothing was deposited yet.");
      break;
    case "Active":
      add("submitWork", ["freelancer"], order.deadline, "Mark the work as delivered.");
      add("requestExtension", ["freelancer"], order.deadline, "Ask the client for a later deadline.");
      add("extendDeadline", ["client"], lateEnd, "Give the freelancer more time.");
      if (now > order.deadline) add("claimRefund", now > lateEnd ? ["anyone"] : ["client"], null, "Send the full price back to the client, because nothing was delivered in time.");
      add("confirmCompletion", ["client"], null, "Pay the freelancer now, even though nothing was marked as delivered. This cannot be undone.");
      break;
    case "Submitted":
      add("confirmCompletion", ["client"], null, "Accept the work, pay the freelancer and leave a rating.");
      add("rejectWork", ["client"], order.reviewDeadline, "Reject the work and open a dispute. The payment stays locked.");
      if (now > order.reviewDeadline) add("claimAfterReview", ["anyone"], null, "Pay the freelancer, because the client did not answer in time.");
      break;
    case "Disputed":
      add("proposeSettlement", both, null, "Propose how to divide the price.");
      add("acceptSettlement", both, null, "Accept the latest proposal of the other side.");
      if (now > arbiterOpens) add("resolveDispute", ["arbiter"], arbiterEnds, "Divide the price between both sides.");
      if (now > arbiterEnds) add("resolveByTimeout", ["anyone"], null, "Split the price in half, because the arbiter did not answer.");
      break;
    case "Completed":
    case "Refunded":
    case "Settled":
    case "Resolved":
      if (order.stars === 0) add("rateOrder", ["client"], order.endedAt + LIMITS.ratingWindow, "Rate the freelancer with 1 to 5 stars.");
  }
  if (["Active", "Submitted", "Disputed"].includes(order.status)) add("refundClient", ["freelancer"], null, "Give up the job and send the full price back to the client.");
  return steps;
}
