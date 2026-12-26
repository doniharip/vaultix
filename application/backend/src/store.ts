import type { Address, Hex } from "viem";
import type { Agreement, ChainEvent, Evidence, Notification, Option, Order, User } from "./types.ts";

/**
 * Satu-satunya pintu ke penyimpanan. Untuk pindah ke PostgreSQL, buat implementasi baru
 * dari interface ini. Bagian lain tidak perlu berubah.
 */
export interface Store {
  getUser(wallet: Address): Promise<User | undefined>;
  saveUser(user: User): Promise<void>;
  listFreelancers(): Promise<User[]>;

  addNonce(nonce: string, expiresAt: number): Promise<void>;
  /** Mengembalikan true hanya sekali untuk setiap nonce yang masih berlaku. */
  consumeNonce(nonce: string): Promise<boolean>;
  addSession(token: string, wallet: Address, expiresAt: number): Promise<void>;
  getSession(token: string): Promise<Address | undefined>;
  deleteSession(token: string): Promise<void>;

  addAgreement(agreement: Agreement): Promise<void>;
  getAgreement(id: string): Promise<Agreement | undefined>;
  findAgreement(freelancer: Address, termsHash: Hex): Promise<Agreement | undefined>;
  listAgreements(wallet: Address): Promise<Agreement[]>;

  getOrder(id: number): Promise<Order | undefined>;
  listOrders(): Promise<Order[]>;
  getOption(id: number): Promise<Option | undefined>;
  listOptions(): Promise<Option[]>;
  listEvents(orderId: number): Promise<ChainEvent[]>;
  /** Menyimpan satu potongan blok sekaligus. Mengembalikan event yang belum pernah tersimpan. */
  applyBlocks(orders: Order[], options: Option[], events: ChainEvent[], nextBlock: bigint): Promise<ChainEvent[]>;
  getNextBlock(): Promise<bigint | undefined>;
  /** Menghapus salinan data blockchain, bukan data pengguna. */
  resetChain(): Promise<void>;

  /** Kurs pasar untuk tampilan saja, rupiah per 1 USDC. Null selama belum diketahui. Kontrak tidak pernah memakainya. */
  getRate(): Promise<number | null>;
  setRate(rate: number): Promise<void>;

  addEvidence(evidence: Evidence): Promise<void>;
  getEvidence(id: string): Promise<Evidence | undefined>;
  listEvidence(orderId: number): Promise<Evidence[]>;

  setReason(orderId: number, text: string, hash: Hex): Promise<void>;
  getReason(orderId: number, hash: Hex): Promise<string | undefined>;
  addReview(agreementId: string, text: string): Promise<boolean>;
  getReview(agreementId: string): Promise<string | undefined>;

  /** Id yang sama tidak disimpan dua kali. */
  addNotification(notification: Notification): Promise<void>;
  listNotifications(wallet: Address): Promise<Notification[]>;
  readNotification(wallet: Address, id: string): Promise<boolean>;
}

/** Penyimpanan demo. Semua isinya hilang saat proses berhenti. */
export class MemoryStore implements Store {
  private users = new Map<Address, User>();
  private nonces = new Map<string, number>();
  private sessions = new Map<string, { wallet: Address; expiresAt: number }>();
  private agreements = new Map<string, Agreement>();
  private orders = new Map<number, Order>();
  private options = new Map<number, Option>();
  private events = new Map<string, ChainEvent>();
  private rate: number | null;
  private nextBlock: bigint | undefined;
  private evidence = new Map<string, Evidence>();
  private reasons = new Map<string, string>();
  private reviews = new Map<string, string>();
  private notifications = new Map<string, Notification>();

  constructor(rate: number | null = 16_000) {
    this.rate = rate;
  }

  async getUser(wallet: Address) {
    return this.users.get(wallet);
  }
  async saveUser(user: User) {
    this.users.set(user.wallet, user);
  }
  async listFreelancers() {
    return [...this.users.values()].filter((u) => u.isFreelancer && u.name);
  }

  async addNonce(nonce: string, expiresAt: number) {
    const now = Date.now();
    for (const [key, expiry] of this.nonces) if (expiry <= now) this.nonces.delete(key);
    this.nonces.set(nonce, expiresAt);
  }
  async consumeNonce(nonce: string) {
    const expiresAt = this.nonces.get(nonce);
    this.nonces.delete(nonce);
    return expiresAt !== undefined && expiresAt > Date.now();
  }
  async addSession(token: string, wallet: Address, expiresAt: number) {
    const now = Date.now();
    for (const [key, session] of this.sessions) if (session.expiresAt <= now) this.sessions.delete(key);
    this.sessions.set(token, { wallet, expiresAt });
  }
  async getSession(token: string) {
    const session = this.sessions.get(token);
    return session && session.expiresAt > Date.now() ? session.wallet : undefined;
  }
  async deleteSession(token: string) {
    this.sessions.delete(token);
  }

  async addAgreement(agreement: Agreement) {
    this.agreements.set(agreement.id, agreement);
  }
  async getAgreement(id: string) {
    return this.agreements.get(id);
  }
  async findAgreement(freelancer: Address, termsHash: Hex) {
    return [...this.agreements.values()].find((a) => a.freelancer === freelancer && a.termsHash === termsHash);
  }
  async listAgreements(wallet: Address) {
    return [...this.agreements.values()].filter((a) => a.freelancer === wallet || a.client === wallet);
  }

  async getOrder(id: number) {
    return this.orders.get(id);
  }
  async listOrders() {
    return [...this.orders.values()];
  }
  async getOption(id: number) {
    return this.options.get(id);
  }
  async listOptions() {
    return [...this.options.values()];
  }
  async getRate() {
    return this.rate;
  }
  async setRate(rate: number) {
    this.rate = rate;
  }
  async listEvents(orderId: number) {
    return [...this.events.values()].filter((e) => e.orderId === orderId);
  }
  async applyBlocks(orders: Order[], options: Option[], events: ChainEvent[], nextBlock: bigint) {
    const fresh = events.filter((e) => !this.events.has(e.key));
    for (const order of orders) this.orders.set(order.id, order);
    for (const option of options) this.options.set(option.id, option);
    for (const event of fresh) this.events.set(event.key, event);
    this.nextBlock = nextBlock;
    return fresh;
  }
  async getNextBlock() {
    return this.nextBlock;
  }
  async resetChain() {
    this.orders.clear();
    this.options.clear();
    this.events.clear();
    this.nextBlock = undefined;
  }

  async addEvidence(evidence: Evidence) {
    this.evidence.set(evidence.id, evidence);
  }
  async getEvidence(id: string) {
    return this.evidence.get(id);
  }
  async listEvidence(orderId: number) {
    return [...this.evidence.values()].filter((e) => e.orderId === orderId);
  }

  async setReason(orderId: number, text: string, hash: Hex) {
    this.reasons.set(`${orderId}:${hash}`, text);
  }
  async getReason(orderId: number, hash: Hex) {
    return this.reasons.get(`${orderId}:${hash}`);
  }
  async addReview(agreementId: string, text: string) {
    if (this.reviews.has(agreementId)) return false;
    this.reviews.set(agreementId, text);
    return true;
  }
  async getReview(agreementId: string) {
    return this.reviews.get(agreementId);
  }

  async addNotification(notification: Notification) {
    if (!this.notifications.has(notification.id)) this.notifications.set(notification.id, notification);
  }
  async listNotifications(wallet: Address) {
    return [...this.notifications.values()].filter((n) => n.wallet === wallet).reverse();
  }
  async readNotification(wallet: Address, id: string) {
    const notification = this.notifications.get(id);
    if (notification?.wallet !== wallet) return false;
    notification.read = true;
    return true;
  }
}
