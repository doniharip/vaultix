import type { Address, Hex } from "viem";

/** Urutannya harus sama dengan enum Status di VaultixEscrow.sol. */
export const STATUS = [
  "None",
  "Created",
  "Active",
  "Submitted",
  "Disputed",
  "Cancelled",
  "Completed",
  "Refunded",
  "Settled",
  "Resolved",
] as const;
export type Status = (typeof STATUS)[number];

/** Urutannya harus sama dengan enum Status di VaultixOptions.sol. */
export const OPTION_STATUS = ["None", "Requested", "Active", "Cancelled", "Exercised", "Released"] as const;
export type OptionStatus = (typeof OPTION_STATUS)[number];

export interface Contact {
  whatsapp: string;
  other: string;
}

export interface User {
  wallet: Address;
  name: string;
  bio: string;
  isFreelancer: boolean;
  isSeller: boolean;
  skills: { skill: string; detail: string }[];
  portfolio: string;
  contact: Contact;
}

export interface Agreement {
  id: string;
  freelancer: Address;
  client: Address;
  category: string;
  deliverable: string;
  notes: string;
  price: bigint;
  duration: number;
  /** Teks persis yang di-hash, supaya kedua pihak bisa memeriksanya sendiri. */
  termsJson: string;
  termsHash: Hex;
  createdAt: number;
}

export interface Order {
  id: number;
  freelancer: Address;
  client: Address;
  price: bigint;
  /** USDC bersih yang diterima freelancer saat order berakhir. */
  paidToFreelancer: bigint;
  duration: number;
  feeBps: number;
  status: Status;
  stars: number;
  fundBy: number;
  deadline: number;
  reviewDeadline: number;
  disputedAt: number;
  endedAt: number;
  termsHash: Hex;
}

export interface Option {
  /** Sama dengan id order. */
  id: number;
  freelancer: Address;
  seller: Address;
  status: OptionStatus;
  /** Rupiah bulat per 1 USDC. */
  strike: bigint;
  premium: bigint;
  /** USDC yang dilindungi. */
  notional: bigint;
  /** Rupiah (2 desimal) yang masih terkunci. */
  locked: bigint;
  expiry: number;
  pendingExpiry: number;
  pendingPremium: bigint;
}

export interface ChainEvent {
  key: string;
  orderId: number;
  name: string;
  args: Record<string, unknown>;
  txHash: Hex;
  block: bigint;
}

/** Blok terakhir yang sudah disalin. Hash-nya dipakai untuk tahu jika blockchain berubah di belakang kita. */
export interface Cursor {
  block: bigint;
  hash: Hex;
}

export interface Evidence {
  id: string;
  orderId: number;
  uploader: Address;
  mime: string;
  hash: Hex;
  data: Buffer;
  createdAt: number;
}

export interface Notification {
  /** Turunan dari kejadian yang diberitahukan, supaya kejadian yang sama tidak dikirim dua kali. */
  id: string;
  wallet: Address;
  orderId: number;
  text: string;
  createdAt: number;
  read: boolean;
}
