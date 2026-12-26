import { createHash } from "node:crypto";
import type { Address, Hex } from "viem";
import type { Db, Queries } from "./db.ts";
import type { Agreement, ChainEvent, Cursor, Evidence, Notification, Option, Order, User } from "./types.ts";

type Row = Record<string, any>;
const hashed = (token: string) => createHash("sha256").update(token).digest("hex");

const toUser = (r: Row): User => ({
  wallet: r.wallet,
  name: r.name,
  bio: r.bio,
  isFreelancer: r.is_freelancer,
  isSeller: r.is_seller,
  skills: r.skills,
  portfolio: r.portfolio,
  contact: { whatsapp: r.whatsapp, other: r.other_contact },
});
const toAgreement = (r: Row): Agreement => ({
  id: r.id,
  freelancer: r.freelancer,
  client: r.client,
  category: r.category,
  deliverable: r.deliverable,
  notes: r.notes,
  price: BigInt(r.price),
  duration: Number(r.duration),
  termsJson: r.terms_json,
  termsHash: r.terms_hash,
  createdAt: Number(r.created_at),
});
const toOrder = (r: Row): Order => ({
  id: Number(r.id),
  freelancer: r.freelancer,
  client: r.client,
  price: BigInt(r.price),
  paidToFreelancer: BigInt(r.paid_to_freelancer),
  duration: Number(r.duration),
  feeBps: r.fee_bps,
  status: r.status,
  stars: r.stars,
  fundBy: Number(r.fund_by),
  deadline: Number(r.deadline),
  reviewDeadline: Number(r.review_deadline),
  disputedAt: Number(r.disputed_at),
  endedAt: Number(r.ended_at),
  termsHash: r.terms_hash,
});
const toOption = (r: Row): Option => ({
  id: Number(r.id),
  freelancer: r.freelancer,
  seller: r.seller,
  status: r.status,
  strike: BigInt(r.strike),
  premium: BigInt(r.premium),
  notional: BigInt(r.notional),
  locked: BigInt(r.locked),
  expiry: Number(r.expiry),
  pendingExpiry: Number(r.pending_expiry),
  pendingPremium: BigInt(r.pending_premium),
});
const toEvidence = (r: Row): Evidence => ({
  id: r.id,
  orderId: Number(r.order_id),
  uploader: r.uploader,
  mime: r.mime,
  hash: r.hash,
  data: Buffer.from(r.data),
  createdAt: Number(r.created_at),
});
const toNotification = (r: Row): Notification => ({
  id: r.id,
  wallet: r.wallet,
  orderId: Number(r.order_id),
  text: r.text,
  createdAt: Number(r.created_at),
  read: r.read,
});

/** Menyimpan satu baris. Baris lama dengan kunci yang sama diganti, kecuali kolom yang tidak disebut. */
function upsert(db: Queries, table: string, key: string, row: Row) {
  const columns = Object.keys(row);
  const values = columns.map((_, i) => `$${i + 1}`);
  const updates = columns.filter((c) => c !== key).map((c) => `${c} = excluded.${c}`);
  return db.query(
    `INSERT INTO ${table} (${columns}) VALUES (${values}) ON CONFLICT (${key}) DO UPDATE SET ${updates}`,
    Object.values(row),
  );
}

/** Satu-satunya pintu ke database. */
export class Store {
  private db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  private async one<T>(map: (row: Row) => T, text: string, params: unknown[]): Promise<T | undefined> {
    const [row] = (await this.db.query(text, params)).rows;
    return row && map(row);
  }
  private async many<T>(map: (row: Row) => T, text: string, params?: unknown[]): Promise<T[]> {
    return (await this.db.query(text, params)).rows.map(map);
  }

  /**
   * Nomor order dimulai dari 1 lagi di setiap kontrak baru. Tanpa pemeriksaan ini, bukti sengketa
   * milik order lama bisa tampil di order baru yang nomornya sama.
   */
  async bindDeployment(id: string) {
    await this.db.query("INSERT INTO meta VALUES ('deployment', $1) ON CONFLICT DO NOTHING", [id]);
    const { rows } = await this.db.query("SELECT value FROM meta WHERE key = 'deployment'");
    if (rows[0]!.value !== id)
      throw new Error("This database belongs to another contract deployment. Use a new database, or run `npm run reset` for the local one.");
  }

  getUser(wallet: Address) {
    return this.one(toUser, "SELECT * FROM users WHERE wallet = $1", [wallet]);
  }
  async saveUser(user: User) {
    await upsert(this.db, "users", "wallet", {
      wallet: user.wallet,
      name: user.name,
      bio: user.bio,
      is_freelancer: user.isFreelancer,
      is_seller: user.isSeller,
      skills: JSON.stringify(user.skills),
      portfolio: user.portfolio,
      whatsapp: user.contact.whatsapp,
      other_contact: user.contact.other,
    });
  }
  /** Membuat profil kosong saat wallet pertama kali masuk. */
  async addUser(wallet: Address) {
    await this.db.query(
      `INSERT INTO users (wallet, name, bio, is_freelancer, is_seller, skills, portfolio, whatsapp, other_contact)
       VALUES ($1, '', '', false, false, '[]', '', '', '') ON CONFLICT DO NOTHING`,
      [wallet],
    );
  }
  listFreelancers() {
    return this.many(toUser, "SELECT * FROM users WHERE is_freelancer AND name <> '' ORDER BY created_at, wallet");
  }

  async addNonce(nonce: string, expiresAt: number) {
    await this.db.query("DELETE FROM nonces WHERE expires_at <= $1", [Date.now()]);
    await this.db.query("INSERT INTO nonces VALUES ($1, $2)", [nonce, expiresAt]);
  }
  /** Mengembalikan true hanya sekali untuk setiap nonce yang masih berlaku. */
  async consumeNonce(nonce: string) {
    const { rows } = await this.db.query("DELETE FROM nonces WHERE nonce = $1 RETURNING expires_at", [nonce]);
    return rows.length > 0 && Number(rows[0]!.expires_at) > Date.now();
  }
  async addSession(token: string, wallet: Address, expiresAt: number) {
    await this.db.query("DELETE FROM sessions WHERE expires_at <= $1", [Date.now()]);
    await this.db.query("INSERT INTO sessions VALUES ($1, $2, $3)", [hashed(token), wallet, expiresAt]);
  }
  getSession(token: string) {
    return this.one((r) => r.wallet as Address, "SELECT wallet FROM sessions WHERE token_hash = $1 AND expires_at > $2", [hashed(token), Date.now()]);
  }
  async deleteSession(token: string) {
    await this.db.query("DELETE FROM sessions WHERE token_hash = $1", [hashed(token)]);
  }

  async addAgreement(a: Agreement) {
    await this.db.query(
      `INSERT INTO agreements (id, freelancer, client, category, deliverable, notes, price, duration, terms_json, terms_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [a.id, a.freelancer, a.client, a.category, a.deliverable, a.notes, a.price.toString(), a.duration, a.termsJson, a.termsHash, a.createdAt],
    );
  }
  getAgreement(id: string) {
    return this.one(toAgreement, "SELECT * FROM agreements WHERE id = $1", [id]);
  }
  findAgreement(freelancer: Address, termsHash: Hex) {
    return this.one(toAgreement, "SELECT * FROM agreements WHERE freelancer = $1 AND terms_hash = $2", [freelancer, termsHash]);
  }
  listAgreements(wallet: Address) {
    return this.many(toAgreement, "SELECT * FROM agreements WHERE freelancer = $1 OR client = $1 ORDER BY created_at, id", [wallet]);
  }
  /** Mengembalikan false jika sudah ada ulasan. */
  async addReview(agreementId: string, text: string) {
    const { rows } = await this.db.query("UPDATE agreements SET review = $2 WHERE id = $1 AND review IS NULL RETURNING id", [agreementId, text]);
    return rows.length > 0;
  }
  async getReview(agreementId: string) {
    return (await this.one((r) => r.review as string | null, "SELECT review FROM agreements WHERE id = $1", [agreementId])) ?? undefined;
  }

  getOrder(id: number) {
    // Nomor dari URL bisa apa saja, sedangkan database menolak yang bukan bilangan bulat.
    if (!Number.isSafeInteger(id)) return Promise.resolve(undefined);
    return this.one(toOrder, "SELECT * FROM orders WHERE id = $1", [id]);
  }
  listOrders() {
    return this.many(toOrder, "SELECT * FROM orders ORDER BY id");
  }
  getOption(id: number) {
    return this.one(toOption, "SELECT * FROM options WHERE id = $1", [id]);
  }
  listOptions() {
    return this.many(toOption, "SELECT * FROM options ORDER BY id");
  }
  /** Angka besar di dalam `args` menjadi teks, sama seperti yang dikirim API. */
  listEvents(orderId: number) {
    return this.many(
      (r): ChainEvent => ({ key: r.key, orderId: Number(r.order_id), name: r.name, args: r.args, txHash: r.tx_hash, block: BigInt(r.block) }),
      "SELECT * FROM events WHERE order_id = $1 ORDER BY seq",
      [orderId],
    );
  }
  /**
   * Menyimpan satu potongan blok sekaligus. Event yang sudah ada dilewati.
   * Di Vercel beberapa salinan backend bisa berjalan bersamaan. Jika `previous` bukan lagi blok terakhir, salinan lain
   * sudah lebih dulu, jadi tidak ada yang disimpan supaya data lama tidak menimpa yang baru. Null berarti belum ada blok.
   */
  async applyBlocks(orders: Order[], options: Option[], events: ChainEvent[], cursor: Cursor, previous?: bigint | null) {
    return this.db.transaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(84533)");
      if (previous !== undefined) {
        const { rows } = await tx.query("SELECT value FROM meta WHERE key = 'cursor'");
        if ((rows[0] ? BigInt(rows[0].value.split(":")[0]) : null) !== previous) return false;
      }
      for (const o of orders)
        await upsert(tx, "orders", "id", {
          id: o.id,
          freelancer: o.freelancer,
          client: o.client,
          price: o.price.toString(),
          paid_to_freelancer: o.paidToFreelancer.toString(),
          duration: o.duration,
          fee_bps: o.feeBps,
          status: o.status,
          stars: o.stars,
          fund_by: o.fundBy,
          deadline: o.deadline,
          review_deadline: o.reviewDeadline,
          disputed_at: o.disputedAt,
          ended_at: o.endedAt,
          terms_hash: o.termsHash,
        });
      for (const o of options)
        await upsert(tx, "options", "id", {
          id: o.id,
          freelancer: o.freelancer,
          seller: o.seller,
          status: o.status,
          strike: o.strike.toString(),
          premium: o.premium.toString(),
          notional: o.notional.toString(),
          locked: o.locked.toString(),
          expiry: o.expiry,
          pending_expiry: o.pendingExpiry,
          pending_premium: o.pendingPremium.toString(),
        });
      for (const e of events)
        await tx.query(
          "INSERT INTO events (key, order_id, name, args, tx_hash, block) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (key) DO NOTHING",
          [e.key, e.orderId, e.name, JSON.stringify(e.args, (_k, v) => (typeof v === "bigint" ? v.toString() : v)), e.txHash, e.block.toString()],
        );
      await upsert(tx, "meta", "key", { key: "cursor", value: `${cursor.block}:${cursor.hash}` });
      return true;
    });
  }
  /** Blok terakhir yang sudah disalin. */
  getCursor() {
    return this.one((r): Cursor => {
      const [block, hash] = r.value.split(":");
      return { block: BigInt(block), hash };
    }, "SELECT value FROM meta WHERE key = $1", ["cursor"]);
  }
  /** Menghapus salinan data blockchain, bukan data pengguna. */
  async resetChain() {
    await this.db.transaction(async (tx) => {
      for (const table of ["orders", "options", "events"]) await tx.query(`DELETE FROM ${table}`);
      await tx.query("DELETE FROM meta WHERE key = 'cursor'");
    });
  }

  /** Kurs pasar untuk tampilan saja, rupiah per 1 USDC. */
  async getRate() {
    return (await this.one((r) => Number(r.value), "SELECT value FROM meta WHERE key = 'rate'", [])) ?? null;
  }
  async setRate(rate: number) {
    await upsert(this.db, "meta", "key", { key: "rate", value: String(rate) });
  }

  /** Mengembalikan true jika pekerjaan ini belum dijalankan siapa pun selama `ms` terakhir, sekaligus mencatatnya. */
  async claim(job: string, ms: number) {
    const now = Date.now();
    const { rows } = await this.db.query(
      `INSERT INTO meta VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value
       WHERE meta.value::bigint <= $3 RETURNING key`,
      [`job:${job}`, String(now), now - ms],
    );
    return rows.length > 0;
  }

  async addEvidence(e: Evidence) {
    await this.db.query("INSERT INTO evidence VALUES ($1, $2, $3, $4, $5, $6, $7)", [e.id, e.orderId, e.uploader, e.mime, e.hash, e.data, e.createdAt]);
  }
  getEvidence(id: string) {
    return this.one(toEvidence, "SELECT * FROM evidence WHERE id = $1", [id]);
  }
  listEvidence(orderId: number) {
    return this.many(toEvidence, "SELECT * FROM evidence WHERE order_id = $1 ORDER BY created_at, id", [orderId]);
  }

  async setReason(orderId: number, text: string, hash: Hex) {
    await this.db.query("INSERT INTO reasons VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [orderId, hash, text]);
  }
  getReason(orderId: number, hash: Hex) {
    return this.one((r) => r.text as string, "SELECT text FROM reasons WHERE order_id = $1 AND hash = $2", [orderId, hash]);
  }

  /** Id yang sama tidak disimpan dua kali. */
  async addNotification(n: Notification) {
    await this.db.query(
      "INSERT INTO notifications (id, wallet, order_id, text, created_at, read) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING",
      [n.id, n.wallet, n.orderId, n.text, n.createdAt, n.read],
    );
  }
  /** 50 notifikasi terbaru. */
  listNotifications(wallet: Address) {
    return this.many(toNotification, "SELECT * FROM notifications WHERE wallet = $1 ORDER BY seq DESC LIMIT 50", [wallet]);
  }
  async readNotification(wallet: Address, id: string) {
    const { rows } = await this.db.query("UPDATE notifications SET read = true WHERE wallet = $1 AND id = $2 RETURNING id", [wallet, id]);
    return rows.length > 0;
  }
}
