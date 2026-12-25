import { randomBytes, randomUUID } from "node:crypto";
import { keccak256, stringToHex, type Address } from "viem";
import type { Config } from "./config.ts";
import type { Agreement } from "./types.ts";

export type Terms = Pick<
  Agreement,
  "freelancer" | "client" | "category" | "deliverable" | "notes" | "price" | "duration"
>;

/**
 * Hash mengikat syarat ke chain dan kontrak tertentu. Salt mencegah orang lain menebak
 * isi syarat dari hash yang terlihat publik di blockchain.
 */
export function createAgreement(
  terms: Terms,
  config: { chainId: number; escrow: Address },
  fixed?: { id: string; salt: string },
): Agreement {
  const termsJson = JSON.stringify({
    version: 2,
    chainId: config.chainId,
    escrow: config.escrow,
    freelancer: terms.freelancer,
    client: terms.client,
    category: terms.category,
    deliverable: terms.deliverable,
    notes: terms.notes,
    price: terms.price.toString(),
    duration: terms.duration,
    salt: fixed?.salt ?? randomBytes(32).toString("hex"),
  });
  return {
    freelancer: terms.freelancer,
    client: terms.client,
    category: terms.category,
    deliverable: terms.deliverable,
    notes: terms.notes,
    price: terms.price,
    duration: terms.duration,
    id: fixed?.id ?? randomUUID(),
    termsJson,
    termsHash: keccak256(stringToHex(termsJson)),
    createdAt: Date.now(),
  };
}

/** Order on-chain hanya dianggap sah jika semua nilainya sama dengan kesepakatan. */
export function matches(agreement: Agreement, order: Omit<Terms, "category" | "deliverable" | "notes">) {
  return (
    agreement.freelancer === order.freelancer &&
    agreement.client === order.client &&
    agreement.price === order.price &&
    agreement.duration === order.duration
  );
}
