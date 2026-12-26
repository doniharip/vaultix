import { randomBytes, randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { getAddress, isAddress, keccak256, stringToHex, toHex, type Address, type Hex } from "viem";
import { generateSiweNonce, parseSiweMessage } from "viem/siwe";
import { createAgreement, matches } from "./agreement.ts";
import type { Chain } from "./chain.ts";
import type { Config } from "./config.ts";
import { CATEGORIES } from "./seed.ts";
import type { Store } from "./store.ts";
import type { Agreement, Evidence, Option, Order, User } from "./types.ts";

const COOKIE = "vaultix_session";
const SESSION_MS = 24 * 3_600_000;
const NONCE_MS = 5 * 60_000;
const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_EVIDENCE_PER_USER = 10;
/** Batas yang sama dengan konstanta kontrak. */
/** Opsi minimal berakhir 3 hari setelah tenggat. */
const OPTION_BUFFER = 3 * 86_400;
const MIN_PRICE = 1_000_000n;
const MAX_UINT128 = (1n << 128n) - 1n;

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const text = (maxLength: number, minLength = 0) => ({ type: "string", minLength, maxLength }) as const;
const body = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  schema: { body: { type: "object", properties, required, additionalProperties: false } },
});

function imageType(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 4).toString("latin1") === "RIFF" && data.subarray(8, 12).toString("latin1") === "WEBP")
    return "image/webp";
  return undefined;
}

export async function buildApp(config: Config, store: Store, chain: Chain, logger = false) {
  const app = Fastify({ logger, bodyLimit: 64 * 1024 });
  const origin = new URL(config.webOrigin);

  app.setReplySerializer((payload) =>
    JSON.stringify(payload, (_key, value) => (typeof value === "bigint" ? value.toString() : value)),
  );
  await app.register(cookie);
  await app.register(rateLimit, { max: 1_000, timeWindow: "1 minute" });
  app.addContentTypeParser(["image/png", "image/jpeg", "image/webp", "text/plain"], { parseAs: "buffer" }, (_r, b, done) =>
    done(null, b),
  );

  app.setErrorHandler((error: Error & { statusCode?: number; validation?: unknown }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    const message = error.validation
      ? `Invalid data: ${error.message}`
      : status >= 500
        ? "Something went wrong on the server"
        : error.message;
    return reply.status(status).send({ error: message });
  });

  // Cookie saja tidak cukup untuk aksi yang mengubah data, jadi asal halaman ikut diperiksa.
  app.addHook("onRequest", async (request) => {
    if (request.method === "GET" || request.method === "HEAD") return;
    if (request.headers.origin && request.headers.origin !== origin.origin)
      throw new HttpError(403, "Requests from this origin are not allowed");
  });

  // ------------------------------------------------------------ Bantuan

  async function auth(request: FastifyRequest): Promise<Address> {
    const token = request.cookies[COOKIE];
    const wallet = token && (await store.getSession(token));
    if (!wallet) throw new HttpError(401, "Sign in first");
    return wallet;
  }

  async function requireArbiter(request: FastifyRequest) {
    const wallet = await auth(request);
    if (wallet !== (await chain.arbiter())) throw new HttpError(403, "Only the arbiter can do this");
    return wallet;
  }

  function walletParam(value: string): Address {
    if (!isAddress(value, { strict: false })) throw new HttpError(400, "That wallet address is not valid");
    return getAddress(value);
  }

  /** Kesepakatan milik order ini, hanya jika semua nilai on-chain cocok. */
  async function linked(order: Order) {
    const agreement = await store.findAgreement(order.freelancer, order.termsHash);
    return agreement && matches(agreement, order) ? agreement : undefined;
  }

  async function orderFor(request: FastifyRequest, idText: string) {
    const wallet = await auth(request);
    const order = await store.getOrder(Number(idText));
    const agreement = order && (await linked(order));
    if (!order || !agreement) throw new HttpError(404, "Order not found");
    const isParty = wallet === order.freelancer || wallet === order.client;
    if (!isParty && !(order.disputedAt > 0 && wallet === (await chain.arbiter())))
      throw new HttpError(404, "Order not found");
    return { wallet, order, agreement, isParty };
  }

  /** Opsi yang dibatalkan sama saja dengan belum ada, karena boleh diminta lagi. */
  const optionView = (option: Option | undefined) => (option && option.status !== "Cancelled" ? option : null);

  async function summary(order: Order, agreement: Agreement) {
    const [freelancer, client] = await Promise.all([store.getUser(order.freelancer), store.getUser(order.client)]);
    return {
      ...order,
      category: agreement.category,
      deliverable: agreement.deliverable,
      option: optionView(await store.getOption(order.id)),
      freelancerName: freelancer?.name ?? "",
      clientName: client?.name ?? "",
    };
  }

  async function detail(order: Order, agreement: Agreement) {
    const events = await store.listEvents(order.id);
    const last = (name: string) => events.findLast((e) => e.name === name);
    const proposal = last("SettlementProposed");
    const resolved = last("DisputeResolved");
    const closed = last("OrderClosed");
    const asked = events.findLast((e) => e.name === "ExtensionRequested" || e.name === "DeadlineExtended");
    return {
      ...(await summary(order, agreement)),
      agreement,
      extension:
        order.status === "Active" && asked?.name === "ExtensionRequested" ? Number(asked.args.newDeadline) : null,
      settlement: order.status === "Disputed" && proposal ? proposal.args : null,
      payout: closed ? closed.args : null,
      reason: resolved ? ((await store.getReason(order.id, resolved.args.reasonHash as Hex)) ?? null) : null,
      review: (await store.getReview(agreement.id)) ?? null,
      events: events.map(({ name, args, txHash, block }) => ({ name, args, txHash, block })),
    };
  }

  /** Statistik diambil dari semua order on-chain, jadi tidak hilang saat data hardcode dimuat ulang. */
  function stats(orders: Order[]) {
    const count = (test: (o: Order) => boolean) => orders.filter(test).length;
    const rated = orders.filter((o) => o.stars > 0);
    const completed = orders.filter((o) => o.status === "Completed");
    return {
      rating: rated.length ? rated.reduce((sum, o) => sum + o.stars, 0) / rated.length : null,
      ratingCount: rated.length,
      completed: completed.length,
      refunded: count((o) => o.status === "Refunded"),
      disputed: count((o) => o.disputedAt > 0),
      volume: completed.reduce((sum, o) => sum + o.price, 0n),
    };
  }

  function publicProfile({ contact: _contact, ...user }: User, orders: Order[]) {
    return { ...user, stats: stats(orders.filter((o) => o.freelancer === user.wallet)) };
  }

  const evidenceView = ({ data, ...evidence }: Evidence) => ({
    ...evidence,
    size: data.length,
    text: evidence.mime === "text/plain" ? data.toString("utf8") : null,
  });

  // -------------------------------------------------------------- Publik

  app.get("/config", async () => ({
    chainId: config.chainId,
    escrow: config.escrow,
    token: config.token,
    feeBps: await chain.feeBps(),
    arbiter: await chain.arbiter(),
    negotiationWindow: await chain.negotiationWindow(),
    chainTime: await chain.now(),
    categories: CATEGORIES,
    rupiah: config.rupiah,
    options: config.options,
    rate: await store.getRate(),
    demo: config.demoSeed,
  }));

  /** Blok terakhir yang sudah disalin. Website menunggu ini setelah transaksi, supaya tampilannya sudah terbaru. */
  app.get("/status", async () => ({ block: Number((await store.getNextBlock()) ?? 0n) - 1 }));

  app.get<{ Querystring: { category?: string } }>("/freelancers", async (request) => {
    const orders = await store.listOrders();
    const { category } = request.query;
    return (await store.listFreelancers())
      .filter((u) => !category || u.skills.some((k) => k.skill === category))
      .map((u) => publicProfile(u, orders))
      .sort((a, b) => (b.stats.rating ?? 0) - (a.stats.rating ?? 0) || b.stats.completed - a.stats.completed);
  });

  app.get<{ Params: { wallet: string } }>("/freelancers/:wallet", async (request) => {
    const user = await store.getUser(walletParam(request.params.wallet));
    if (!user?.isFreelancer || !user.name) throw new HttpError(404, "Freelancer not found");
    const orders = await store.listOrders();
    const reviews = [];
    for (const order of orders.filter((o) => o.freelancer === user.wallet && o.stars > 0)) {
      const agreement = await linked(order);
      reviews.push({
        orderId: order.id,
        category: agreement?.category ?? null,
        stars: order.stars,
        status: order.status,
        price: order.price,
        text: (agreement && (await store.getReview(agreement.id))) ?? null,
        endedAt: order.endedAt,
      });
    }
    return { ...publicProfile(user, orders), reviews: reviews.reverse() };
  });

  // --------------------------------------------------------------- Login

  app.post("/auth/nonce", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async () => {
    const nonce = generateSiweNonce();
    await store.addNonce(nonce, Date.now() + NONCE_MS);
    return { nonce };
  });

  app.post<{ Body: { message: string; signature: Hex } }>(
    "/auth/verify",
    { ...body({ message: text(4_000, 1), signature: text(4_000, 4) }), config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const { message, signature } = request.body;
      const fail = new HttpError(401, "Sign-in failed. Try signing again.");
      const fields = parseSiweMessage(message);
      if (!fields.address || !fields.nonce || fields.chainId !== config.chainId || fields.uri !== origin.origin) throw fail;
      if (!(await store.consumeNonce(fields.nonce))) throw fail;
      const valid = await chain.client
        .verifySiweMessage({ message, signature, domain: origin.host, nonce: fields.nonce })
        .catch(() => false);
      if (!valid) throw fail;

      const wallet = getAddress(fields.address);
      if (!(await store.getUser(wallet)))
        await store.saveUser({ wallet, name: "", bio: "", isFreelancer: false, isSeller: false, skills: [], portfolio: "", contact: { whatsapp: "", other: "" } });
      const token = randomBytes(32).toString("hex");
      await store.addSession(token, wallet, Date.now() + SESSION_MS);
      reply.setCookie(COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: origin.protocol === "https:",
        path: "/",
        maxAge: SESSION_MS / 1_000,
      });
      return { wallet };
    },
  );

  app.post("/auth/logout", async (request, reply) => {
    const token = request.cookies[COOKIE];
    if (token) await store.deleteSession(token);
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true };
  });

  // -------------------------------------------------------------- Profil

  app.get("/me", async (request) => {
    const wallet = await auth(request);
    return { ...(await store.getUser(wallet))!, isArbiter: wallet === (await chain.arbiter()) };
  });

  app.patch<{ Body: Omit<User, "wallet"> }>(
    "/me",
    body({
      name: { ...text(50, 2), pattern: "\\S.*\\S" },
      bio: text(500),
      isFreelancer: { type: "boolean" },
      isSeller: { type: "boolean" },
      portfolio: { type: "string", maxLength: 200, pattern: "^(https://\\S+)?$" },
      skills: {
        type: "array",
        maxItems: CATEGORIES.length,
        items: {
          type: "object",
          properties: { skill: { enum: CATEGORIES }, detail: text(60) },
          required: ["skill", "detail"],
          additionalProperties: false,
        },
      },
      contact: {
        type: "object",
        properties: { whatsapp: { type: "string", pattern: "^([0-9]{8,15})?$" }, other: text(120) },
        required: ["whatsapp", "other"],
        additionalProperties: false,
      },
    }),
    async (request) => {
      const wallet = await auth(request);
      const { name, bio, isFreelancer, isSeller, skills, portfolio, contact } = request.body;
      if (!contact.whatsapp && !contact.other.trim()) throw new HttpError(400, "Add at least one contact");
      const user: User = { wallet, name: name.trim(), bio, isFreelancer, isSeller, skills, portfolio, contact };
      await store.saveUser(user);
      return user;
    },
  );

  app.get<{ Params: { wallet: string } }>(
    "/freelancers/:wallet/contact",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 hour",
          hook: "preHandler",
          keyGenerator: async (request: FastifyRequest) =>
            `contact:${(await store.getSession(request.cookies[COOKIE] ?? "")) ?? request.ip}`,
        },
      },
    },
    async (request) => {
      await auth(request);
      const user = await store.getUser(walletParam(request.params.wallet));
      if (!user?.isFreelancer) throw new HttpError(404, "Freelancer not found");
      return user.contact;
    },
  );

  // --------------------------------------------------------- Kesepakatan

  interface AgreementBody {
    client: string;
    category: string;
    deliverable: string;
    notes: string;
    price: string;
    duration: number;
  }
  const amount = { type: "string", pattern: "^[0-9]{1,39}$" };

  app.post<{ Body: AgreementBody }>(
    "/agreements",
    body({
      client: text(42, 42),
      category: { enum: CATEGORIES },
      deliverable: { ...text(200, 3), pattern: "\\S" },
      notes: text(1_000),
      price: amount,
      duration: { type: "integer", minimum: 3_600, maximum: 90 * 86_400 },
    }),
    async (request) => {
      const freelancer = await auth(request);
      const client = walletParam(request.body.client);
      const price = BigInt(request.body.price);
      if (!(await store.getUser(freelancer))?.isFreelancer) throw new HttpError(403, "Turn on the freelancer role on the Account page first");
      if (client === freelancer) throw new HttpError(400, "The client cannot be your own wallet");
      const arbiter = await chain.arbiter();
      if (client === arbiter || freelancer === arbiter) throw new HttpError(400, "The arbiter cannot take part in an order");
      if (!(await store.getUser(client))?.name) throw new HttpError(400, "This client has no Vaultix profile yet. Ask them to connect this wallet here and save their profile first.");
      if (price < MIN_PRICE || price > MAX_UINT128) throw new HttpError(400, "The price must be at least 1 USDC");
      const { category, deliverable, notes, duration } = request.body;
      const agreement = createAgreement({ freelancer, client, category, deliverable, notes, price, duration }, config);
      await store.addAgreement(agreement);
      return agreement;
    },
  );

  app.get<{ Params: { id: string } }>("/agreements/:id", async (request) => {
    const wallet = await auth(request);
    const agreement = await store.getAgreement(request.params.id);
    if (!agreement || (agreement.freelancer !== wallet && agreement.client !== wallet))
      throw new HttpError(404, "Agreement not found");
    return agreement;
  });

  // --------------------------------------------------------------- Order

  app.get("/orders", async (request) => {
    const wallet = await auth(request);
    const mine = (await store.listOrders()).filter((o) => o.freelancer === wallet || o.client === wallet);
    const orders = [];
    const used = new Set<string>();
    for (const order of mine.reverse()) {
      const agreement = await linked(order);
      if (!agreement) continue;
      used.add(agreement.id);
      orders.push(await summary(order, agreement));
    }
    const drafts = (await store.listAgreements(wallet)).filter((a) => a.freelancer === wallet && !used.has(a.id));
    return { orders, drafts };
  });

  app.get<{ Params: { id: string } }>("/orders/:id", async (request) => {
    const { order, agreement } = await orderFor(request, request.params.id);
    return detail(order, agreement);
  });

  app.post<{ Params: { id: string }; Body: Buffer }>(
    "/orders/:id/evidence",
    { bodyLimit: MAX_IMAGE },
    async (request) => {
      const { wallet, order, isParty } = await orderFor(request, request.params.id);
      if (!isParty) throw new HttpError(403, "Only the two sides of an order can upload evidence");
      if (!["Active", "Submitted", "Disputed"].includes(order.status))
        throw new HttpError(409, "Evidence can only be added while the order is open");
      const data = request.body;
      if (!Buffer.isBuffer(data) || data.length === 0) throw new HttpError(400, "The evidence is empty");
      const isText = request.headers["content-type"]?.startsWith("text/plain");
      const mime = isText ? "text/plain" : imageType(data);
      if (!mime) throw new HttpError(415, "Images must be PNG, JPEG or WebP");
      if (isText && data.length > 4_000) throw new HttpError(413, "The evidence text is too long");
      const mine = (await store.listEvidence(order.id)).filter((e) => e.uploader === wallet);
      if (mine.length >= MAX_EVIDENCE_PER_USER) throw new HttpError(409, "Each side can add up to 10 pieces of evidence");
      const evidence: Evidence = {
        id: randomUUID(),
        orderId: order.id,
        uploader: wallet,
        mime,
        hash: keccak256(toHex(data)),
        data,
        createdAt: Date.now(),
      };
      await store.addEvidence(evidence);
      return evidenceView(evidence);
    },
  );

  app.get<{ Params: { id: string } }>("/orders/:id/evidence", async (request) => {
    const { order } = await orderFor(request, request.params.id);
    return (await store.listEvidence(order.id)).map(evidenceView);
  });

  app.get<{ Params: { id: string } }>("/evidence/:id", async (request, reply: FastifyReply) => {
    await auth(request);
    const evidence = await store.getEvidence(request.params.id);
    if (!evidence) throw new HttpError(404, "Evidence not found");
    await orderFor(request, String(evidence.orderId));
    return reply
      .header("x-content-type-options", "nosniff")
      .header("cache-control", "private, no-store")
      .type(evidence.mime)
      .send(evidence.data);
  });

  app.post<{ Params: { id: string }; Body: { text: string } }>(
    "/orders/:id/review",
    body({ text: { ...text(1_000, 1), pattern: "\\S" } }),
    async (request) => {
      const { wallet, order, agreement } = await orderFor(request, request.params.id);
      if (wallet !== order.client) throw new HttpError(403, "Only the client can write a review");
      if (order.stars === 0) throw new HttpError(409, "Rate the order with your wallet first");
      if (!(await store.addReview(agreement.id, request.body.text.trim()))) throw new HttpError(409, "This order already has a review");
      return { ok: true };
    },
  );

  // ---------------------------------------------------------------- Opsi

  /** Yang boleh dilihat penjual: angka opsi dan rekam jejak freelancer, bukan isi kesepakatan. */
  function offer(option: Option, order: Order, orders: Order[]) {
    return {
      ...option,
      orderStatus: order.status,
      deadline: order.deadline,
      paidToFreelancer: order.paidToFreelancer,
      stats: stats(orders.filter((o) => o.freelancer === option.freelancer)),
    };
  }

  /** Permintaan yang masih bisa diterima penjual saat ini. */
  app.get("/options", async (request) => {
    const wallet = await auth(request);
    const [orders, options, now] = [await store.listOrders(), await store.listOptions(), await chain.now()];
    const byId = new Map(orders.map((o) => [o.id, o]));
    return options.flatMap((option) => {
      const order = byId.get(option.id);
      if (option.status !== "Requested" || order?.status !== "Active") return [];
      if (now > order.deadline || option.expiry < order.deadline + OPTION_BUFFER) return [];
      if (wallet === order.client || wallet === order.freelancer) return [];
      return [offer(option, order, orders)];
    });
  });

  /** Opsi yang rupiahnya disediakan pengguna ini. */
  app.get("/options/mine", async (request) => {
    const wallet = await auth(request);
    const orders = await store.listOrders();
    const byId = new Map(orders.map((o) => [o.id, o]));
    return (await store.listOptions())
      .filter((o) => o.seller === wallet)
      .map((o) => offer(o, byId.get(o.id)!, orders))
      .reverse();
  });

  // Kurs hanya untuk tampilan. Di demo siapa pun bisa mengubahnya untuk mencoba kurs naik dan turun.
  app.get("/rate", async () => ({ rate: await store.getRate() }));
  app.post<{ Body: { rate: number } }>(
    "/rate",
    body({ rate: { type: "integer", minimum: 1_000, maximum: 100_000 } }),
    async (request) => {
      if (!config.demoSeed) throw new HttpError(403, "The rate can only be changed in the local demo");
      await auth(request);
      await store.setRate(request.body.rate);
      return { rate: request.body.rate };
    },
  );

  // ------------------------------------------------------------- Arbiter

  app.get("/arbiter/disputes", async (request) => {
    await requireArbiter(request);
    const result = [];
    for (const order of await store.listOrders()) {
      const agreement = order.status === "Disputed" && (await linked(order));
      if (agreement) result.push(await summary(order, agreement));
    }
    return result.sort((a, b) => a.disputedAt - b.disputedAt);
  });

  app.post<{ Params: { id: string }; Body: { text: string } }>(
    "/arbiter/disputes/:id/reason",
    body({ text: { ...text(2_000, 10), pattern: "\\S" } }),
    async (request) => {
      await requireArbiter(request);
      const { order } = await orderFor(request, request.params.id);
      if (order.status !== "Disputed") throw new HttpError(409, "This order is not in dispute");
      const reason = request.body.text.trim();
      const reasonHash = keccak256(stringToHex(reason));
      await store.setReason(order.id, reason, reasonHash);
      return { reasonHash };
    },
  );

  // ---------------------------------------------------------- Notifikasi

  app.get("/notifications", async (request) => (await store.listNotifications(await auth(request))).slice(0, 50));

  app.patch<{ Params: { id: string } }>("/notifications/:id", async (request) => {
    if (!(await store.readNotification(await auth(request), request.params.id)))
      throw new HttpError(404, "Notification not found");
    return { ok: true };
  });

  return app;
}
