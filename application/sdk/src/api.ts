import { getAddress, type Address, type Hex, type WalletClient } from "viem";
import { createSiweMessage } from "viem/siwe";
import type { Deployment } from "./deployments.ts";

export interface Skill {
  skill: string;
  detail: string;
}
export interface Freelancer {
  wallet: Address;
  name: string;
  bio: string;
  portfolio: string;
  isFreelancer: boolean;
  isSeller: boolean;
  skills: Skill[];
  stats: { rating: number | null; ratingCount: number; completed: number; refunded: number; disputed: number; volume: string };
}
export interface Review {
  orderId: number;
  category: string | null;
  stars: number;
  status: string;
  price: string;
  text: string | null;
  endedAt: number;
}
export interface ProfileInput {
  name: string;
  bio: string;
  isFreelancer: boolean;
  isSeller: boolean;
  skills: Skill[];
  /** An https address, or empty. */
  portfolio: string;
  /** Only people who signed in can see this. At least one is needed. */
  contact: { whatsapp: string; other: string };
}
export interface AgreementInput {
  client: Address;
  category: string;
  deliverable: string;
  notes?: string;
  /** In the smallest unit of USDC. */
  price: bigint;
  /** In seconds. */
  duration: number;
}
export interface Agreement extends Omit<AgreementInput, "price"> {
  id: string;
  freelancer: Address;
  price: string;
  /** The exact text behind `termsHash`. */
  termsJson: string;
  termsHash: Hex;
}
export interface SiteConfig extends Omit<Deployment, "rpcUrl"> {
  feeBps: number;
  arbiter: Address;
  negotiationWindow: number;
  categories: string[];
  /** Market rate in rupiah per 1 USDC, for display only. */
  rate: number | null;
}

/**
 * The part of Vaultix that is not on the blockchain: profiles, agreements and evidence. Use it on a server or in a script.
 * A browser on another site cannot call it, because the session belongs to the Vaultix site.
 */
export class VaultixApi {
  private readonly origin: string;
  private cookie: string | undefined;

  /** `site` is the address of the website, for example https://vaultix.example. */
  constructor(site: string) {
    this.origin = new URL(site).origin;
  }

  private async call<T>(path: string, { method, json, raw, type }: { method?: string; json?: unknown; raw?: Uint8Array | string; type?: string } = {}): Promise<T> {
    const body = json !== undefined ? JSON.stringify(json) : raw;
    const response = await fetch(`${this.origin}/api${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        ...(body !== undefined && { "content-type": json !== undefined ? "application/json" : type! }),
        ...(this.cookie && { cookie: this.cookie }),
      },
      body: body as BodyInit | undefined,
      signal: AbortSignal.timeout(30_000),
    });
    const session = response.headers.getSetCookie().find((c) => c.startsWith("vaultix_session="));
    if (session) this.cookie = session.split(";")[0];
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error((data as { error?: string } | null)?.error ?? `Vaultix answered with status ${response.status}`);
    return data as T;
  }

  getConfig() {
    return this.call<SiteConfig>("/config");
  }
  listFreelancers(skill?: string) {
    return this.call<Freelancer[]>(`/freelancers${skill ? `?category=${encodeURIComponent(skill)}` : ""}`);
  }
  getFreelancer(wallet: Address) {
    return this.call<Freelancer & { reviews: Review[] }>(`/freelancers/${getAddress(wallet)}`);
  }

  /** Signs a free message to prove who you are. The session lasts 24 hours and stays in this object. */
  async signIn(wallet: WalletClient) {
    const account = wallet.account;
    if (!account) throw new Error("The wallet needs an account");
    const [{ chainId }, { nonce }] = await Promise.all([this.getConfig(), this.call<{ nonce: string }>("/auth/nonce", { method: "POST" })]);
    const message = createSiweMessage({
      address: getAddress(account.address),
      chainId,
      domain: new URL(this.origin).host,
      uri: this.origin,
      version: "1",
      nonce,
      statement: "Sign in to Vaultix. This signature does not move any funds.",
    });
    const signature = await wallet.signMessage({ account, message });
    return this.call<{ wallet: Address }>("/auth/verify", { json: { message, signature } });
  }
  async signOut() {
    await this.call("/auth/logout", { method: "POST" });
    this.cookie = undefined;
  }

  saveProfile(profile: ProfileInput) {
    return this.call<ProfileInput & { wallet: Address }>("/me", { method: "PATCH", json: profile });
  }
  /** Made by the freelancer. Use its `termsHash` in `createOrder`, with the same client, price and duration. */
  createAgreement({ notes = "", price, ...rest }: AgreementInput) {
    return this.call<Agreement>("/agreements", { json: { ...rest, notes, price: price.toString() } });
  }
  /** Only for the freelancer and client of the order, and for the arbiter during a dispute. */
  getOrder(id: number) {
    return this.call<{ id: number; status: string; agreement: Agreement; review: string | null; reason: string | null }>(`/orders/${id}`);
  }
  /** Adds a text or a PNG, JPEG or WebP image of up to 4 MB. Use the returned hash in `submitWork` or `rejectWork`. */
  addEvidence(id: number, evidence: string | { data: Uint8Array; type: "image/png" | "image/jpeg" | "image/webp" }) {
    return typeof evidence === "string"
      ? this.call<{ id: string; hash: Hex }>(`/orders/${id}/evidence`, { raw: evidence, type: "text/plain" })
      : this.call<{ id: string; hash: Hex }>(`/orders/${id}/evidence`, { raw: evidence.data, type: evidence.type });
  }
}
