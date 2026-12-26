import { toRupiah, usdc, rupiah, rate as perUsdc } from "./format";

/** The role demo: a simulation in the browser that follows the same rules as the contracts. */
export const ROLES = {
  freelancer: {
    name: "Freelancer",
    steps: ["Order", "Protect", "Deliver", "Payment", "Swap", "Done"],
    text: "Create an order, lock a rupiah rate, deliver the work and get paid.",
  },
  client: {
    name: "Client",
    steps: ["Choose", "Address", "Deposit", "Check", "Done"],
    text: "Choose a freelancer, pay into escrow and check the result.",
  },
  "option-seller": {
    name: "Option seller",
    steps: ["Rupiah", "Requests", "Wait", "Rate", "Done"],
    text: "Lock rupiah for a freelancer and earn a premium.",
  },
  arbiter: {
    name: "Arbiter",
    steps: ["Case", "Decide", "Done"],
    text: "Read what both sides say and split the payment.",
  },
} as const;
export type Role = keyof typeof ROLES;

export type Holder = "freelancer" | "client" | "seller" | "escrow" | "lock" | "fee";
export type Actor = "freelancer" | "client" | "option-seller" | "arbiter" | "vaultix";
type Unit = "usdc" | "idr";
/** Amounts use the units of the tokens: 6 decimals for USDC and 2 for rupiah. */
export type Balances = Record<Unit, Record<Holder, bigint>>;

export interface Happening {
  by: Actor;
  text: string;
  /** Contract function behind it. Left out when it happens off-chain. */
  call?: string;
  day?: number;
  moves?: [unit: Unit, from: Holder, to: Holder, amount: bigint][];
}
export interface Order {
  title: string;
  category: string;
  price: bigint;
  days: number;
}
export interface Option {
  strike: bigint;
  premium: bigint;
  /** USDC the option covers: the price after the fee. */
  notional: bigint;
  ends: number;
}
export interface State {
  /** Position in the steps of the role. Everything else about the screen follows from `stage`. */
  step: number;
  stage: string;
  day: number;
  balances: Balances;
  /** Balances before the last action, to show what it changed. */
  before: Balances | null;
  log: (Happening & { day: number })[];
  /** How many of the latest entries in `log` belong to the last action. */
  fresh: number;
  order: Order | null;
  option: Option | null;
  /** USDC the freelancer received. */
  paid: bigint;
  rate: bigint;
  /** How the story ended, for the last screen. */
  ending: string;
}

export const USDC = 1_000_000n;
export const RP = 100n;
export const START_RATE = 16_000n;
export const REVIEW_DAYS = 2;
export const PROPOSAL = 70n;
export const ARBITER_SHARE = 60n;

const nobody = (): Record<Holder, bigint> => ({ freelancer: 0n, client: 0n, seller: 0n, escrow: 0n, lock: 0n, fee: 0n });

export function start(money: { usdc?: Partial<Record<Holder, bigint>>; idr?: Partial<Record<Holder, bigint>> } = {}): State {
  return {
    step: 0, stage: "", day: 0, before: null, log: [], fresh: 0,
    balances: { usdc: { ...nobody(), ...money.usdc }, idr: { ...nobody(), ...money.idr } },
    order: null, option: null, paid: 0n, rate: START_RATE, ending: "",
  };
}

/** Applies what happened, in order, and moves to the next screen. */
export function advance(s: State, next: Partial<State> & Pick<State, "step" | "stage">, happenings: Happening[]): State {
  const balances: Balances = { usdc: { ...s.balances.usdc }, idr: { ...s.balances.idr } };
  let day = s.day;
  const entries = happenings.map((h) => {
    day = Math.max(day, h.day ?? day);
    for (const [unit, from, to, amount] of h.moves ?? []) {
      if (balances[unit][from] < amount) throw new Error("There is not enough balance for this.");
      balances[unit][from] -= amount;
      balances[unit][to] += amount;
    }
    return { ...h, day };
  });
  return { ...s, day, balances, before: s.balances, log: [...s.log, ...entries], fresh: entries.length, ...next };
}

/** The platform keeps 5% of what the freelancer is paid. Refunds and arbiter decisions are free. */
export const fee = (amount: bigint) => (amount * 500n) / 10_000n;
export const net = (amount: bigint) => amount - fee(amount);
/** Rupiah a seller has to lock, rounded up like the contract does. */
export const cover = (amount: bigint, strike: bigint) => (amount * strike + 9_999n) / 10_000n;
export const part = (amount: bigint, percent: bigint) => (amount * percent) / 100n;

/** The freelancer hands in the work two days before the deadline, or on the first day of a short job. */
export const deliveryDay = (days: number) => Math.max(1, days - 2);

export const deposited = (price: bigint): Happening => ({
  by: "client", call: "fundOrder", text: `accepted the agreement and deposited ${usdc(price)}`, moves: [["usdc", "client", "escrow", price]],
});

export const accepted = (price: bigint): Happening => ({
  by: "client", call: "confirmCompletion", text: `accepted the work, so ${usdc(net(price))} was paid out after the fee`,
  moves: [["usdc", "escrow", "freelancer", net(price)], ["usdc", "escrow", "fee", fee(price)]],
});

/** Both sides agreed on a split. The fee only applies to the freelancer's part. */
export const settled = (by: Actor, price: bigint, share: bigint): Happening => ({
  by, call: "acceptSettlement", text: `accepted the split: ${usdc(net(share))} to the freelancer after the fee, ${usdc(price - share)} to the client`,
  moves: [["usdc", "escrow", "freelancer", net(share)], ["usdc", "escrow", "fee", fee(share)], ["usdc", "escrow", "client", price - share]],
});

export const decided = (price: bigint, share: bigint): Happening => ({
  by: "arbiter", call: "resolveDispute", text: `decided: ${usdc(share)} to the freelancer and ${usdc(price - share)} to the client, without a fee`,
  moves: [["usdc", "escrow", "freelancer", share], ["usdc", "escrow", "client", price - share]],
});

/** Once the order is closed, rupiah that can never be used goes back to the seller. */
export function shrunk(option: Option | null, paid: bigint): Happening[] {
  if (!option || paid >= option.notional) return [];
  const extra = cover(option.notional, option.strike) - cover(paid, option.strike);
  return [{
    by: "vaultix", call: paid === 0n ? "release" : "releaseExcess", text: `returned ${rupiah(extra)} to the option seller, because it can no longer be used`,
    moves: [["idr", "lock", "seller", extra]],
  }];
}

const usable = (option: Option, paid: bigint) => (paid < option.notional ? paid : option.notional);

export function swapped(option: Option, paid: bigint): Happening {
  const amount = usable(option, paid);
  const received = toRupiah(amount, option.strike);
  const rest = cover(amount, option.strike) - received;
  return {
    by: "freelancer", call: "exercise", text: `swapped ${usdc(amount)} for ${rupiah(received)} at ${perUsdc(String(option.strike))}`,
    moves: [["usdc", "freelancer", "seller", amount], ["idr", "lock", "freelancer", received], ["idr", "lock", "seller", rest]],
  };
}

export function ended(option: Option, paid: bigint): Happening {
  const locked = cover(usable(option, paid), option.strike);
  return {
    by: "vaultix", call: "release", day: option.ends, text: `returned ${rupiah(locked)} to the option seller, because the option ended`,
    moves: [["idr", "lock", "seller", locked]],
  };
}
