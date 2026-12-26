import type { Address, Hex } from "viem";

/** The API sends token amounts as integer strings, in the smallest unit. */
type Amount = string;

export interface AppConfig {
  chainId: number;
  escrow: Address;
  token: Address;
  feeBps: number;
  arbiter: Address;
  /** Seconds before the arbiter may decide a dispute. */
  negotiationWindow: number;
  chainTime: number;
  categories: string[];
  rupiah: Address;
  options: Address;
  /** Market rate in rupiah per 1 USDC, or null while it is unknown. For display only, the contracts never read it. */
  rate: number | null;
  /** True in the local demo, where the displayed rate can be changed. */
  demo: boolean;
}
export interface Profile {
  wallet: Address;
  name: string;
  bio: string;
  isFreelancer: boolean;
  isSeller: boolean;
  skills: { skill: string; detail: string }[];
  portfolio: string;
}
export interface Me extends Profile {
  contact: { whatsapp: string; other: string };
  isArbiter: boolean;
}
export interface Freelancer extends Profile {
  stats: { rating: number | null; ratingCount: number; completed: number; refunded: number; disputed: number; volume: Amount };
}
export interface FreelancerDetail extends Freelancer {
  reviews: { orderId: number; category: string | null; stars: number; status: string; price: Amount; text: string | null }[];
}
export interface Agreement {
  id: string;
  freelancer: Address;
  client: Address;
  category: string;
  deliverable: string;
  notes: string;
  price: Amount;
  duration: number;
  termsJson: string;
  termsHash: Hex;
}
/** Rate protection for one order. `id` is the order id. */
export interface Option {
  id: number;
  freelancer: Address;
  seller: Address;
  status: string;
  /** Rupiah per 1 USDC. */
  strike: Amount;
  premium: Amount;
  notional: Amount;
  /** Rupiah still locked, with 2 decimals. */
  locked: Amount;
  expiry: number;
  pendingExpiry: number;
  pendingPremium: Amount;
}
/** What a seller sees: numbers and track record, never the agreement itself. */
export interface Offer extends Option {
  orderStatus: string;
  deadline: number;
  paidToFreelancer: Amount;
  stats: Freelancer["stats"];
}
export interface OrderSummary {
  id: number;
  freelancer: Address;
  client: Address;
  freelancerName: string;
  clientName: string;
  category: string;
  deliverable: string;
  price: Amount;
  duration: number;
  feeBps: number;
  status: string;
  stars: number;
  fundBy: number;
  deadline: number;
  reviewDeadline: number;
  disputedAt: number;
  endedAt: number;
  termsHash: Hex;
  paidToFreelancer: Amount;
  option: Option | null;
}
export interface OrderDetail extends OrderSummary {
  agreement: Agreement;
  /** Deadline the freelancer asked for, until the client answers. */
  extension: number | null;
  settlement: { proposer: Address; priceToFreelancer: Amount } | null;
  payout: { toFreelancer: Amount; toClient: Amount; fee: Amount } | null;
  reason: string | null;
  review: string | null;
  events: { name: string; args: Record<string, unknown>; txHash: Hex }[];
}
export interface Evidence {
  id: string;
  uploader: Address;
  mime: string;
  hash: Hex;
  text: string | null;
}
export interface Notification {
  id: string;
  orderId: number;
  text: string;
  read: boolean;
}

export async function api<T>(path: string, options: { method?: string; json?: unknown; raw?: Blob | string; type?: string } = {}) {
  const { json, raw, type } = options;
  const response = await fetch(`/api${path}`, {
    method: options.method ?? (json !== undefined || raw !== undefined ? "POST" : "GET"),
    headers: json !== undefined ? { "content-type": "application/json" } : type ? { "content-type": type } : undefined,
    body: json !== undefined ? JSON.stringify(json) : raw,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "The backend is not responding");
  return data as T;
}
