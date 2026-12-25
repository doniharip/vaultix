import type { Config } from "./config.ts";
import type { Store } from "./store.ts";
import type { User } from "./types.ts";
import { createAgreement, type Terms } from "./agreement.ts";

export const CATEGORIES = ["Design", "Web development", "Writing", "Video editing", "Marketing"];

/** Wallet bawaan Anvil. Private key-nya diketahui umum, jadi hanya untuk blockchain lokal. */
export const DEMO = {
  owner: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  arbiter: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  treasury: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  client: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
  freelancerA: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
  freelancerB: "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc",
  freelancerC: "0x976EA74026E726554dB657fA54763abd0C3a0aa9",
  seller: "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f",
} as const;

// Nomor kontak contoh sengaja tidak valid supaya tidak mengarah ke orang sungguhan.
const users: User[] = [
  {
    wallet: DEMO.client,
    name: "Demo Client",
    bio: "Sample account for trying the client side.",
    isFreelancer: false,
    isSeller: false,
    skills: [],
    portfolio: "",
    contact: { whatsapp: "620000000001", other: "" },
  },
  {
    wallet: DEMO.freelancerA,
    name: "Demo Freelancer A",
    bio: "Brand identity and landing pages for small teams.",
    isFreelancer: true,
    isSeller: false,
    skills: [
      { skill: "Design", detail: "Logos and brand systems" },
      { skill: "Web development", detail: "Next.js landing pages" },
    ],
    portfolio: "https://example.com/freelancer-a",
    contact: { whatsapp: "620000000002", other: "Telegram: demo-freelancer-a" },
  },
  {
    wallet: DEMO.freelancerB,
    name: "Demo Freelancer B",
    bio: "Short-form video and product demos.",
    isFreelancer: true,
    isSeller: false,
    skills: [
      { skill: "Video editing", detail: "Reels and product demos" },
      { skill: "Marketing", detail: "Campaign clips" },
    ],
    portfolio: "https://example.com/freelancer-b",
    contact: { whatsapp: "620000000003", other: "" },
  },
  {
    wallet: DEMO.freelancerC,
    name: "Demo Freelancer C",
    bio: "New here, with no order history yet.",
    isFreelancer: true,
    isSeller: false,
    skills: [{ skill: "Writing", detail: "English and Indonesian articles" }],
    portfolio: "",
    contact: { whatsapp: "620000000004", other: "" },
  },
  {
    wallet: DEMO.seller,
    name: "Demo Option Seller",
    bio: "Sample account that locks rupiah for freelancers.",
    isFreelancer: false,
    isSeller: true,
    skills: [],
    portfolio: "",
    contact: { whatsapp: "620000000005", other: "" },
  },
];

const usdc = (n: number) => BigInt(n) * 1_000_000n;
const DAY = 86_400;

/** `outcome` dijalankan ke blockchain lokal oleh scripts/dev-chain.ts. */
export const SEED_ORDERS: (Omit<Terms, "notes"> & {
  outcome: { stars: number; refund?: boolean; option?: { strike: bigint; premium: bigint } };
  review: string;
})[] = [
  {
    freelancer: DEMO.freelancerA,
    client: DEMO.client,
    category: "Design",
    deliverable: "Logo and brand guide for a coffee shop",
    price: usdc(400),
    duration: 2 * DAY,
    outcome: { stars: 5, option: { strike: 16_000n, premium: usdc(8) } },
    review: "Sample review: clear process and a great result.",
  },
  {
    freelancer: DEMO.freelancerA,
    client: DEMO.client,
    category: "Web development",
    deliverable: "Landing page with a contact form",
    price: usdc(800),
    duration: 3 * DAY,
    outcome: { stars: 4 },
    review: "Sample review: good work, delivered close to the deadline.",
  },
  {
    freelancer: DEMO.freelancerB,
    client: DEMO.client,
    category: "Video editing",
    deliverable: "Three 30-second product clips",
    price: usdc(300),
    duration: DAY,
    outcome: { stars: 2, refund: true },
    review: "Sample review: nothing was delivered, but the refund arrived right away.",
  },
];

export function seedAgreements(config: Pick<Config, "chainId" | "escrow">) {
  return SEED_ORDERS.map((order, i) =>
    createAgreement({ ...order, notes: "Sample data" }, config, { id: `seed-${i + 1}`, salt: `demo-seed-${i + 1}` }),
  );
}

export async function seed(store: Store, config: Pick<Config, "chainId" | "escrow">) {
  for (const user of users) await store.saveUser(structuredClone(user));
  for (const [i, agreement] of seedAgreements(config).entries()) {
    await store.addAgreement(agreement);
    await store.addReview(agreement.id, SEED_ORDERS[i]!.review);
  }
}
