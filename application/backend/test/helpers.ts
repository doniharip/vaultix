import { createSiweMessage } from "viem/siwe";
import type { Abi, Hex } from "viem";
import { escrowAbi, optionsAbi } from "../src/abi.ts";
import { buildApp } from "../src/app.ts";
import { Chain } from "../src/chain.ts";
import { config as base, type Config } from "../src/config.ts";
import { Indexer } from "../src/indexer.ts";
import { Keeper } from "../src/keeper.ts";
import { seed } from "./seed.ts";
import { openDb, type Db } from "../src/db.ts";
import { Store } from "../src/store.ts";
import { account, startAnvil } from "../scripts/local.ts";

export const CLIENT = 3;
export const FREELANCER = 4;
export const FREELANCER_B = 5;
export const ARBITER = 1;
export const STRANGER = 7;
export const SELLER = 8;
export const NOTE = `0x${"ab".repeat(32)}` as Hex;

export async function setup(port: number, negotiationWindow?: number) {
  const local = await startAnvil(port);
  const contracts = await local.deploy(negotiationWindow);
  const { escrow, options } = contracts;
  await local.fundUsers(contracts, [CLIENT, FREELANCER, FREELANCER_B, SELLER]);
  const config: Config = { ...base, rpcUrl: local.rpcUrl, ...contracts, startBlock: 0n, confirmations: 0n };

  const databases: Db[] = [];
  /** Backend baru dengan database kosong, atau dengan database yang sudah ada. */
  async function node(db?: Db) {
    const isNew = !db;
    if (!db) databases.push((db = await openDb()));
    const store = new Store(db);
    if (isNew) await seed(store);
    const chain = new Chain(config);
    const app = await buildApp(config, store, chain);
    const indexer = new Indexer(chain, store, config);
    const logs: string[] = [];
    const keeper = new Keeper(chain, store, config, config.keeperKey, (m) => logs.push(m));
    const cookies = new Map<number, string>();

    async function siwe(index: number, overrides: Record<string, unknown> = {}) {
      const { nonce } = (await app.inject({ method: "POST", url: "/auth/nonce" })).json();
      const message = createSiweMessage({
        address: account(index).address,
        chainId: config.chainId,
        domain: "localhost:3000",
        uri: "http://localhost:3000",
        version: "1",
        nonce,
        ...overrides,
      });
      return { message, signature: await account(index).signMessage({ message }) };
    }
    const verify = (payload: object) => app.inject({ method: "POST", url: "/auth/verify", payload });

    async function call(index: number | null, method: "GET" | "POST" | "PATCH", url: string, payload?: any, type?: string) {
      if (index !== null && !cookies.has(index)) {
        const response = await verify(await siwe(index));
        if (response.statusCode !== 200) throw new Error(response.body);
        cookies.set(index, response.headers["set-cookie"]!.toString().split(";")[0]!);
      }
      const headers: Record<string, string> = index === null ? {} : { cookie: cookies.get(index)! };
      if (type) headers["content-type"] = type;
      return app.inject({ method, url, payload, headers });
    }
    return { db, store, app, indexer, keeper, logs, siwe, verify, call };
  }

  const api = await node();
  const send = (index: number, fn: string, ...args: unknown[]) => local.send(index, escrow, fn, args);
  const sendOption = (index: number, fn: string, ...args: unknown[]) =>
    local.send(index, options, fn, args, optionsAbi as Abi);

  /** Kesepakatan lewat API, lalu order on-chain. Harga 1.000 USDC, lama kerja 1 hari. */
  async function create() {
    const response = await api.call(FREELANCER, "POST", "/agreements", {
      client: account(CLIENT).address,
      category: "Design",
      deliverable: "Logo toko kopi",
      notes: "",
      price: "1000000000",
      duration: 86_400,
    });
    if (response.statusCode !== 200) throw new Error(response.body);
    const { termsHash } = response.json();
    await send(FREELANCER, "createOrder", account(CLIENT).address, 1_000_000_000n, 86_400n, termsHash);
    const id = Number(await local.test.readContract({ address: escrow, abi: escrowAbi, functionName: "orderCount" }));
    return { id, termsHash: termsHash as Hex };
  }
  async function active() {
    const { id, termsHash } = await create();
    await send(CLIENT, "fundOrder", id, termsHash);
    return id;
  }
  /** Order aktif dengan opsi Rp16.000 dan premi 20 USDC, berakhir sekian hari setelah tenggat. */
  async function covered(days = 3) {
    const id = await active();
    const { deadline } = await local.test.readContract({ address: escrow, abi: escrowAbi, functionName: "getOrder", args: [BigInt(id)] });
    const terms = [16_000n, 20_000_000n, deadline + BigInt(days * 86_400)];
    await sendOption(FREELANCER, "requestOption", id, ...terms);
    await sendOption(SELLER, "acceptOption", id, ...terms);
    return { id, deadline: Number(deadline) };
  }
  /** Mengindeks lalu mengambil detail order lewat API. */
  async function order(id: number, viewer = CLIENT) {
    await api.indexer.tick();
    return (await api.call(viewer, "GET", `/orders/${id}`)).json();
  }
  const close = async () => {
    await api.app.close();
    for (const db of databases) await db.close();
    local.child.kill();
  };
  return { ...local, ...contracts, config, node, api, send, sendOption, create, active, covered, order, close };
}

